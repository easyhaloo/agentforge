import type { StoredChangeset } from "../../shared/api/identity";

/** Read-only projection of current records. Write and merge authorization remain server-owned. */
export function currentChangesetGates(changeset: StoredChangeset["changeset"]) {
  const revision = changeset.revisions.at(-1);
  const evaluation = [...changeset.evaluations].reverse().find(item => item.revision_id === revision?.id);
  // The latest evaluation must pass, but active evidence is scoped to the revision.
  const evidence = changeset.evidence.filter(item => item.revision_id === revision?.id && item.status === "active");
  const byReviewer = new Map<string, (typeof changeset.reviews)[number]>();
  const latestDecision = new Map<string, "approved" | "rejected">();
  for (const review of changeset.reviews) {
    if (review.revision_id !== revision?.id) continue;
    if (review.status === "pending" || review.status === "approved" || review.status === "rejected") {
      byReviewer.set(review.reviewer, review);
    }
    if (review.status === "approved" || review.status === "rejected") {
      latestDecision.set(review.reviewer, review.status);
    }
  }
  const reviews = [...byReviewer.values()];
  const reviewIDs = new Set(reviews.map(review => review.id));
  const decisions = [...latestDecision.values()];
  return {
    revision, evaluation, evidence, reviews,
    historicalReviews: changeset.reviews.filter(review => !reviewIDs.has(review.id)),
    historicalEvaluations: changeset.evaluations.filter(item => item.id !== evaluation?.id),
    approvals: decisions.filter(decision => decision === "approved").length,
    requiredApprovals: Math.max(1, changeset.required_approvals ?? 1),
    rejected: decisions.includes("rejected"),
  };
}
