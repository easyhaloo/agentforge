import { useTranslation } from "react-i18next";
import { currentChangesetGates } from "../../../features/changesets/current-gates";
import type { StoredChangeset } from "../../../shared/api/identity";

export function ChangesetGateChecklist({ item }: { item: StoredChangeset }) {
  const { t } = useTranslation("changesets");
  const { revision, evaluation, evidence, approvals, requiredApprovals, rejected } = currentChangesetGates(item.changeset);
  const evaluated = evaluation?.status === "passed";
  const verified = evaluated && evidence.length > 0;
  const approved = verified && !rejected && approvals >= requiredApprovals;
  const gates = [
    { name: "revision", passed: !!revision, detail: revision ? `${revision.ref} · ${revision.commit_sha.slice(0, 12)}` : t("gate.noRevision") },
    { name: "evaluation", passed: evaluated, detail: t(evaluated ? "gate.evaluationPassed" : evaluation?.status === "failed" ? "gate.evaluationFailed" : "gate.noEvaluation") },
    { name: "evidence", passed: verified, detail: t(verified ? "gate.evidenceActive" : "gate.noEvidence") },
    { name: "review", passed: approved, detail: t(rejected ? "gate.reviewRejected" : !verified ? "gate.reviewNeedsEvidence" : approved ? "gate.approvalsMet" : "gate.approvalsMissing", { approvals, required: requiredApprovals }) },
  ] as const;

  return <section className="changeset-gates" aria-label={t("gate.title")}>
    <h4>{t("gate.title")}</h4>
    {item.status === "closed" && <p className="changeset-hint">{t("gate.closed")}</p>}
    <ul>{gates.map(gate => <li key={gate.name}>
      <div><strong>{t(`lifecycle.${gate.name}`)}</strong><span className={`status ${gate.passed ? "success" : "muted"}`}>{t(gate.passed ? "gate.passed" : "gate.blocked")}</span></div>
      <p>{gate.detail}</p>
    </li>)}</ul>
  </section>;
}
