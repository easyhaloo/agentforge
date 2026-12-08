package delivery

import (
	"bytes"
	"errors"
	"slices"
	"strings"
	"testing"
)

func TestTargetRevisionAndMerge(t *testing.T) {
	now := listFilterEpoch
	c, err := NewChangeset("cs", "web", "Release", "author", now)
	listFilterMust(t, err)
	c.Targets = []ChangesetTarget{{"web", "main", "topic"}, {"api", "stable", "backport"}}
	base, head, next := strings.Repeat("a", 40), strings.Repeat("b", 40), strings.Repeat("c", 64)
	pins := []RevisionTarget{{"api", "backport", head, "", base}, {"web", "topic", next, head, base}}
	rejected := func(want error, run func() error) {
		t.Helper()
		before := listFilterSnapshot(t, c)
		if err := run(); !errors.Is(err, want) || !bytes.Equal(before, listFilterSnapshot(t, c)) {
			t.Fatalf("rejected operation: got %v, want %v and unchanged changeset", err, want)
		}
	}
	for _, bad := range [][]RevisionTarget{nil, pins[:1], {pins[0], pins[0]}, {pins[0], {Repository: "other"}}, {pins[0], {"web", "other", head, "", base}}, {pins[0], {"web", "topic", head, "", ""}}, {pins[0], {"web", "topic", "bad", "", base}}} {
		rejected(ErrInvalidInput, func() error { return c.AddTargetRevision("rev", bad, "author", now) })
	}
	listFilterMust(t, c.AddTargetRevision("rev", pins, "author", now))
	rejected(ErrInvalidInput, func() error { return c.AddTargetRevision("rev", pins, "author", now) })
	rejected(ErrInvalidInput, func() error { return c.AddGitRevision("bypass", "topic", head, "", "author", now) })
	revision, _ := c.CurrentRevision()
	if revision.Targets[0] != pins[1] || revision.Targets[1] != pins[0] || revision.CommitSHA != pins[1].CommitSHA {
		t.Fatalf("first revision = %+v", revision)
	}
	results := []MergeTarget{{"api", "stable", next}, {"web", "main", head}}
	merge := func() error { return c.CompleteTargetMerge("merge", "maintainer", results, now) }
	rejected(ErrEvaluationRequired, merge)
	listFilterMust(t, c.RecordEvaluation("eval", "rev", EvaluationPassed, "", "worker", now))
	rejected(ErrEvidenceRequired, merge)
	listFilterMust(t, c.AttachEvidence("ev", "rev", "eval", "report", "uri", "worker", now))
	rejected(ErrReviewRequired, merge)
	listFilterMust(t, c.SubmitReview("review", "rev", "reviewer", "", now))
	c.Draft = true
	rejected(ErrDraftPullRequest, func() error { return c.DecideReview("review", true, "reviewer", "", now) })
	rejected(ErrDraftPullRequest, merge)
	if c.Lifecycle() != LifecycleDraft {
		t.Fatal(c.Lifecycle())
	}
	c.Draft = false
	listFilterMust(t, c.DecideReview("review", true, "reviewer", "", now))
	for _, bad := range [][]MergeTarget{nil, results[:1], {results[0], results[0]}, {results[0], {"other", "main", head}}, {results[0], {"web", "topic", head}}, {results[0], {"web", "main", strings.Repeat("0", 40)}}} {
		rejected(ErrInvalidInput, func() error { return c.CompleteTargetMerge("merge", "maintainer", bad, now) })
	}
	rejected(ErrInvalidInput, func() error { return c.CompleteMerge("merge", "maintainer", "main", head, now) })
	listFilterMust(t, c.ApplyTargetPush("push", "api", "backport", GitRevision{CommitSHA: next, ParentSHA: head}, "author", now))
	listFilterMust(t, c.ApplyTargetPush("push", "api", "backport", GitRevision{CommitSHA: next, ParentSHA: head}, "author", now))
	r, _ := c.CurrentRevision()
	if len(c.Revisions) != 2 || r.Targets[0] != pins[1] || r.Targets[1].CommitSHA != next || r.Targets[1].BaseSHA != base || revision.Targets[1] != pins[0] || c.Evidence[0].Status != EvidenceStale || c.Reviews[0].Status != ReviewStale {
		t.Fatalf("after secondary push: %+v", c)
	}
	rejected(ErrEvaluationRequired, merge)
	listFilterMust(t, c.RecordEvaluation("eval2", "push", EvaluationPassed, "", "worker", now))
	listFilterMust(t, c.AttachEvidence("ev2", "push", "eval2", "report", "uri", "worker", now))
	listFilterMust(t, c.SubmitReview("review2", "push", "reviewer", "", now))
	listFilterMust(t, c.DecideReview("review2", true, "reviewer", "", now))
	listFilterMust(t, merge())
	rejected(ErrAlreadyMerged, merge)
	if c.Merge.RevisionID != "push" || !slices.Equal(c.Merge.Targets, []MergeTarget{results[1], results[0]}) {
		t.Fatalf("merge=%+v", c.Merge)
	}
	for _, target := range results {
		if !slices.ContainsFunc(c.Audit, func(a AuditEvent) bool {
			return a.Operation == "merge.target_completed" && a.Actor == "maintainer" && a.TargetID == ID(target.Repository) && a.Outcome == target.MergeCommitSHA
		}) {
			t.Fatalf("missing audit for %+v", target)
		}
	}
}

func TestTargetRepositoryList(t *testing.T) {
	c := &Changeset{ID: "cross", Repository: "web", Targets: []ChangesetTarget{{Repository: "web"}, {Repository: "api"}}}
	items := []StoredChangeset{{Changeset: c}, {Changeset: &Changeset{ID: "legacy", Repository: "api", Closed: true}}}
	for _, filter := range []ListFilter{{Repository: "api", State: "open"}, {Repository: "web", Query: " API "}} {
		got, counts := FilterAndPage(items, filter, 1, 0)
		if len(got) != 1 || got[0].Changeset != c || counts.Total != 1 || counts.Open != 1 || (filter.Repository == "api" && counts.Closed != 1) {
			t.Fatalf("%+v: got %v, %+v", filter, got, counts)
		}
	}
}

func TestSharedBaseAndSourcePushRefreshesBothPins(t *testing.T) {
	now := listFilterEpoch
	c, err := NewChangeset("cs", "repo", "Release", "author", now)
	listFilterMust(t, err)
	c.Targets = []ChangesetTarget{{"repo", "main", "main"}}
	old, head := strings.Repeat("b", 40), strings.Repeat("c", 40)
	snapshot := RevisionTarget{Repository: "repo", Ref: "main", BaseSHA: old, CommitSHA: old}
	listFilterMust(t, c.AddTargetRevision("initial", []RevisionTarget{snapshot}, "author", now))
	update := GitRevision{CommitSHA: head, ParentSHA: old}
	listFilterMust(t, c.ApplyTargetPush("push", "repo", "main", update, "author", now))
	listFilterMust(t, c.ApplyTargetPush("replay", "repo", "main", update, "author", now))
	got, _ := c.CurrentRevision()
	if len(c.Revisions) != 2 || c.Revisions[0].Targets[0] != snapshot || got.Targets[0].BaseSHA != head || got.Targets[0].CommitSHA != head || got.Targets[0].ParentSHA != old {
		t.Fatalf("revisions after push/replay: %+v", c.Revisions)
	}
}

func TestDraftPullRequestCanBecomeReady(t *testing.T) {
	c := &Changeset{Draft: true, PullRequest: &PullRequest{Draft: true}}
	listFilterMust(t, c.SetReadyState("author", listFilterEpoch))
	if c.Draft || c.PullRequest.Draft || errors.Is(c.ValidateMerge(), ErrDraftPullRequest) {
		t.Fatal("ready pull request retained its draft gate")
	}
}
