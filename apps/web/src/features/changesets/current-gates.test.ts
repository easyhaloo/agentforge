import { describe, expect, it } from "vitest";
import type { ChangesetReview, StoredChangeset } from "../../shared/api/identity";
import { currentChangesetGates } from "./current-gates";

const review = (id: string, reviewer: string, status: ChangesetReview["status"], revision_id = "current"): ChangesetReview => ({
  id, reviewer, status, revision_id, comment: "", created_at: "",
});
const changeset: StoredChangeset["changeset"] = {
  id: "change", repository: "team/api", title: "Change", created_by: "author", required_approvals: 2,
  revisions: [{ id: "current", ref: "main", commit_sha: "a".repeat(40), created_at: "" }],
  evaluations: [], evidence: [], reviews: [], audit: [],
};

describe("current changeset gates", () => {
  it("counts distinct reviewers and keeps a rejection blocking a pending re-review", () => {
    const reviews = [review("old", "C", "approved", "prior"), review("1", "A", "approved"), review("2", "A", "approved"),
      review("3", "B", "rejected"), review("4", "B", "pending")];
    const pending = currentChangesetGates({ ...changeset, reviews });
    expect(pending.reviews.map(item => item.id)).toEqual(["2", "4"]);
    expect(pending.historicalReviews.map(item => item.id)).toEqual(["old", "1", "3"]);
    expect(pending).toMatchObject({ approvals: 1, requiredApprovals: 2, rejected: true });

    reviews.push(review("5", "B", "approved"));
    expect(currentChangesetGates({ ...changeset, reviews })).toMatchObject({ approvals: 2, rejected: false });
  });

  it("keeps active evidence for the same revision across a failed evaluation and passing retry", () => {
    const earlier = { id: "earlier", revision_id: "current", status: "passed", summary: "", created_at: "" };
    const prior = { ...earlier, id: "old", revision_id: "prior" };
    const failure = { ...earlier, id: "failure", status: "failed" };
    const retry = { ...earlier, id: "retry" };
    const artifact = { id: "evidence", revision_id: "current", evaluation_id: "earlier", status: "active", kind: "report", uri: "", created_at: "" };
    const evidence = [artifact, { ...artifact, id: "prior", revision_id: "prior", evaluation_id: "old" }, { ...artifact, id: "stale", status: "stale" }];
    const failed = currentChangesetGates({ ...changeset, evaluations: [prior, earlier, failure], evidence });
    expect(failed).toMatchObject({ evaluation: failure, evidence: [artifact] });

    const recovered = currentChangesetGates({ ...changeset, evaluations: [prior, earlier, failure, retry], evidence });
    expect(recovered).toMatchObject({ evaluation: retry, evidence: [artifact] });
    expect(recovered.historicalEvaluations.map(item => item.id)).toEqual(["old", "earlier", "failure"]);
  });
});
