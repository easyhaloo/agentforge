import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { changesetAPI, type ChangesetTarget, type Merge, type Revision } from "../../../shared/api/identity";
import { translateError } from "../../../shared/api/errors";
import { Button } from "../../../shared/ui";

type Preview = Awaited<ReturnType<typeof changesetAPI.previewTarget>>;
type Outcome = { status: Preview["status"] | "moved" | "unavailable"; paths?: string[]; error?: string };

export function ChangesetTargetMerge({ org, targets, revision, merge, previewAllowed, canMerge, busy, onMerge }: {
  org: string; targets: ChangesetTarget[]; revision?: Revision; merge?: Merge; previewAllowed: boolean;
  canMerge: boolean; busy: boolean; onMerge: () => Promise<boolean>;
}) {
  const { t } = useTranslation("changesets");
  const [attempt, setAttempt] = useState(0);
  const [results, setResults] = useState<Record<string, Outcome>>({});
  useEffect(() => {
    if (!previewAllowed || merge || !revision) return;
    const controller = new AbortController();
    // The Git preview service accepts one simulation at a time.
    async function preview() {
      for (const target of targets) {
        let outcome: Outcome = { status: "unavailable" };
        const pin = revision?.targets?.find(s => s.repository === target.repository);
        if (pin) {
          try {
            const data = await changesetAPI.previewTarget(org, target, controller.signal);
            if (data.target?.sha !== pin.base_sha || data.sources?.length !== 1 || data.sources[0].sha !== pin.commit_sha) {
              outcome = { status: "moved" };
            } else if (["clean", "conflict", "non_fast_forward"].includes(data.status)) {
              outcome = { status: data.status, paths: data.conflictPaths };
            }
          } catch (cause) {
            outcome.error = translateError(cause, t, "changesets:targetDetail.unavailable");
          }
        }
        if (controller.signal.aborted) return;
        setResults(previous => ({ ...previous, [target.repository]: outcome }));
      }
    }
    void preview();
    return () => controller.abort();
  }, [org, targets, revision, merge, previewAllowed, attempt, t]);

  const allClean = previewAllowed && targets.every(target => results[target.repository]?.status === "clean");
  const checking = previewAllowed && !!revision && targets.some(target => !results[target.repository]);
  return <section className="changeset-targets" aria-label={t("tabs.merge")}>
    <h4>{t(merge ? "targetDetail.outcomes" : "targetDetail.previews")}</h4>
    {targets.map(target => {
      const outcome = results[target.repository];
      const receipt = merge?.targets?.find(row => row.repository === target.repository);
      return <div key={target.repository} className="target-preview" data-repository={target.repository}>
        <strong>{target.repository}</strong> · {target.base_branch} ← {target.source_branch}
        {merge ? <div>{receipt ? t("detail.mergedAs", { commit: receipt.merge_commit_sha, ref: receipt.target_ref }) : t("targetDetail.noOutcome")}</div>
          : <div role="status">{outcome ? t(`targetDetail.${outcome.status}`) : t(checking ? "targetDetail.checking" : "targetDetail.unchecked")}
            {outcome?.error && ` · ${outcome.error}`}
            {!!outcome?.paths?.length && <ul>{outcome.paths.map(path => <li key={path}><code>{path}</code></li>)}</ul>}
          </div>}
      </div>;
    })}
    {!merge && <div className="org-actions">
      {previewAllowed && revision && <Button disabled={checking || busy} onClick={() => { setResults({}); setAttempt(n => n + 1); }}>{t("targetDetail.recheck")}</Button>}
      <Button className="button primary" disabled={!canMerge || !allClean || busy} onClick={async () => {
        if (!await onMerge()) { setResults({}); setAttempt(n => n + 1); }
      }}>{t("detail.mergeButton")}</Button>
    </div>}
  </section>;
}
