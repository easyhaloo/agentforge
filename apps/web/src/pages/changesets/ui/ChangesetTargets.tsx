import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { changesetAPI, type Changeset, type ChangesetTarget, type ChangesetTargetComparison, type Revision } from "../../../shared/api/identity";
import { translateError } from "../../../shared/api/errors";
import { Button, DataTable, Label } from "../../../shared/ui";
import { RepositoryDiffViewer } from "../../repositories/RepositoryDiffViewer";
import "./changeset-targets.css";

export function TargetMatrix({ targets, revision, merge }: { targets: ChangesetTarget[]; revision?: Revision; merge?: Changeset["merge"] }) {
  const { t } = useTranslation("changesets");
  return <section className="changeset-targets" aria-label={t("targetDetail.matrix")}>
    <h4>{t("targetDetail.matrix")}</h4>
    <DataTable className="changeset-target-matrix" data={targets} rowKey="repository" showColumnVisibility={false} aria-label={t("targetDetail.matrix")} columns={[
      { key: "repository", title: t("lifecycle.repository") },
      { key: "branches", title: t("targetDetail.branches"), render: (_, target) => `${target.base_branch} ← ${target.source_branch}` },
      { key: "pin", title: t("targetDetail.pinned"), render: (_, target) => {
        const sha = revision?.targets?.find(pin => pin.repository === target.repository)?.commit_sha;
        return <code title={sha}>{sha?.slice(0, 12) || "—"}</code>;
      } },
      { key: "merge", title: t("lifecycle.merge"), render: (_, target) => {
        if (!merge) return <Label>{t("targetDetail.unmerged")}</Label>;
        const merged = merge.targets?.some(row => row.repository === target.repository);
        return <Label variant={merged ? "success" : "attention"}>{t(merged ? "status.merged" : "targetDetail.noOutcome")}</Label>;
      } },
    ]}/>
  </section>;
}

export function TargetRevisions({ targets, revisions, disabled, onRefresh }: {
  targets: ChangesetTarget[]; revisions: Revision[]; disabled: boolean; onRefresh: (targets: ChangesetTarget[]) => void;
}) {
  const { t } = useTranslation("changesets");
  return <section className="changeset-targets" aria-label={t("tabs.revisions")}>
    <div className="org-actions">{targets.map(target => <Button key={target.repository} disabled={disabled}
      onClick={() => onRefresh([target])}>{t("targetDetail.refresh", { repository: target.repository })}</Button>)}
      <Button disabled={disabled} onClick={() => onRefresh(targets)}>{t("targetDetail.refreshAll")}</Button></div>
    {[...revisions].reverse().map((entry, i) => <details key={entry.id} open={i === 0} data-revision={entry.id}>
      <summary>{t("targetDetail.snapshot", { number: revisions.length - i })}{i === 0 && ` · ${t("detail.currentRevision")}`}</summary>
      <ul>{entry.targets?.map(pin => <li key={pin.repository} data-repository={pin.repository}><strong>{pin.repository}</strong> · {pin.ref}
        <div>{t("targetDetail.base")} <code>{pin.base_sha}</code> → {t("targetDetail.head")} <code>{pin.commit_sha}</code></div></li>)}</ul>
    </details>)}
    {!revisions.length && <p>{t("detail.noRevision")}</p>}
  </section>;
}

export function TargetFiles({ org, id, targets, revision }: { org: string; id: string; targets: ChangesetTarget[]; revision: Revision }) {
  const { t } = useTranslation("changesets");
  const [attempt, setAttempt] = useState(0);
  const [files, setFiles] = useState<ChangesetTargetComparison[]>();
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    setError(""); setFiles(undefined);
    void changesetAPI.getComparison(org, id).then(data => {
      if (!live) return;
      const rows = 'targets' in data ? data.targets : [];
      const ordered = targets.map(target => rows.find(row => row.repository === target.repository));
      if (rows.length !== targets.length || !ordered.every((row): row is ChangesetTargetComparison => {
        const pin = revision.targets?.find(s => s.repository === row?.repository);
        return !!row && !!pin && row.base_sha === pin.base_sha && row.head_sha === pin.commit_sha;
      })) { setError(t("pulls:errors.comparisonChanged")); return; }
      setFiles(ordered);
    }, cause => { if (live) setError(translateError(cause, t, "pulls:errors.compareFailed")); });
    return () => { live = false; };
  }, [org, id, targets, revision, attempt, t]);
  if (error) return <div role="alert">{error} <Button onClick={() => setAttempt(n => n + 1)}>{t("common:actions.retry")}</Button></div>;
  if (!files) return <p role="status">{t("common:status.loading")}</p>;
  return <section className="changeset-targets changeset-diff" aria-label={t("tabs.files")}>
    {files.map(row => <details key={row.repository} data-repository={row.repository} open>
      <summary><strong>{row.repository}</strong> · {row.base_branch} ← {row.source_branch}</summary>
      <RepositoryDiffViewer patch={row.patch}/>
    </details>)}
  </section>;
}
