import { Label } from "../../../shared/ui";
import { Link } from "react-router-dom";
import { changesetPath } from "../../../shared/routing";
import { useTranslation } from "react-i18next";
import { currentChangesetGates } from "../../../features/changesets/current-gates";
import type { StoredChangeset } from "../../../shared/api/identity";

export function ChangesetGateChecklist({ item, handle }: { item: StoredChangeset; handle: string }) {
  const { t } = useTranslation("changesets");
  const { revision, evaluation, evidence, approvals, requiredApprovals, rejected } = currentChangesetGates(item.changeset);
  const evaluated = evaluation?.status === "passed";
  const verified = evaluated && evidence.length > 0;
  const approved = verified && !rejected && approvals >= requiredApprovals;
  const gates = [
    { name: "revision", passed: !!revision, detail: revision?.targets?.length ? t("targetDetail.snapshot", { number: item.changeset.revisions.length }) : revision ? `${revision.ref} · ${revision.commit_sha.slice(0, 12)}` : t("gate.noRevision") },
    { name: "evaluation", passed: evaluated, detail: t(evaluated ? "gate.evaluationPassed" : evaluation?.status === "failed" ? "gate.evaluationFailed" : "gate.noEvaluation") },
    { name: "evidence", passed: verified, detail: t(verified ? "gate.evidenceActive" : "gate.noEvidence") },
    { name: "review", passed: approved, detail: t(rejected ? "gate.reviewRejected" : !verified ? "gate.reviewNeedsEvidence" : approved ? "gate.approvalsMet" : "gate.approvalsMissing", { approvals, required: requiredApprovals }) },
  ] as const;

  return <section className="changeset-gates" aria-label={t("gate.title")}>
    <h4>{t("gate.title")}</h4>
    {item.status === "closed" && <p className="changeset-hint">{t("gate.closed")}</p>}
    <ul>{gates.map(gate => <li key={gate.name}>
      <div><strong>{t(`lifecycle.${gate.name}`)}</strong><Label variant={gate.passed ? "success" : "default"}>{t(gate.passed ? "gate.passed" : "gate.blocked")}</Label></div>
      <p>{gate.detail}</p>
      {!!item.changeset.targets?.length && <Link to={changesetPath(handle, item.changeset.id,
        gate.name === "revision" ? "revisions" : gate.name === "evidence" ? "evaluation" : gate.name)}>{t(`targetDetail.gates.${gate.name}`)}</Link>}
    </li>)}</ul>
  </section>;
}
