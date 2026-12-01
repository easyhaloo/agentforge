package postgres

import (
	"encoding/json"
	"os"
	"testing"
	"time"

	"github.com/easyhaloo/agentforge/backend/api/internal/delivery"
	"github.com/jackc/pgx/v5"
)

func TestChangesetRelationMigration(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("requires PostgreSQL")
	}
	ctx := t.Context()
	dsn = slugScratchDatabase(t, dsn, 64)
	conn, err := pgx.Connect(ctx, dsn)
	lockMust(t, err)
	defer conn.Close(ctx)
	const migration = "066_changeset_relations.sql"
	lockMust(t, slugApplyMigrationsBefore(ctx, conn, migration))
	_, err = conn.Exec(ctx, `INSERT INTO organizations (id,name,slug) VALUES ('org','Org','org')`)
	lockMust(t, err)

	now := time.Date(2026, 11, 17, 10, 0, 0, 0, time.UTC)
	c, err := delivery.NewChangeset("legacy", "team/repo", "Legacy", "author", now)
	lockMust(t, err)
	c.PullRequest = &delivery.PullRequest{BaseBranch: "main", SourceBranch: "topic", Description: "description"}
	lockMust(t, c.AddPullRequestRevision("z-old", delivery.GitRevision{CommitSHA: "older"}, "base", "author", now))
	lockMust(t, c.AddPullRequestRevision("a-current", delivery.GitRevision{CommitSHA: "head", ParentSHA: "older"}, "base", "author", now))
	lockMust(t, c.RecordEvaluationAgainstBase("eval", "a-current", "base", delivery.EvaluationPassed, "passed", "worker", now))
	lockMust(t, c.AttachEvidence("ev", "a-current", "eval", "report", "artifact://report", "worker", now))
	lockMust(t, c.AssignReview("review", "a-current", "reviewer", "author", "please review", now))
	lockMust(t, c.DecideReview("review", true, "reviewer", "approved", now))
	c.PullRequest.Comments = []delivery.PRComment{{ID: "comment", Author: "reviewer", Body: "comment", RevisionID: "a-current", Path: "file", Side: "right", Line: 3, ResolvedBy: "author", ResolvedAt: &now, CreatedAt: now}}
	intent := delivery.PullMergeIntent{ID: "merge", RevisionID: "a-current", Actor: "author", CreatedAt: now, Strategy: "squash", MergeMessageTitle: "Title", MergeMessageBody: "Body", Candidate: delivery.MergePreview{
		Target: delivery.PinnedRef{Ref: "main", SHA: "base"}, CandidateSHA: "candidate", TreeSHA: "tree", Status: "clean",
		Sources: []delivery.PinnedRef{{Ref: "topic", SHA: "head"}, {Ref: "another", SHA: "other"}},
	}}
	state, err := json.Marshal(c)
	lockMust(t, err)
	intentJSON, err := json.Marshal(intent)
	lockMust(t, err)
	_, err = conn.Exec(ctx, `INSERT INTO delivery_changesets (organization_id,id,repository,title,state,pull_merge_intent)
		VALUES ('org',$1,$2,$3,$4,$5)`, c.ID, c.Repository, c.Title, state, intentJSON)
	lockMust(t, err)
	_, err = conn.Exec(ctx, `INSERT INTO delivery_changesets (organization_id,id,repository,title,state)
		VALUES ('org','draft','team/repo','Draft','{"id":"draft","repository":"team/repo","title":"Draft","revisions":null,"evaluations":null,"evidence":null,"reviews":null,"audit":null}')`)
	lockMust(t, err)

	store, err := Open(ctx, dsn)
	lockMust(t, err)
	t.Cleanup(store.Close)
	definition, err := migrations.ReadFile("migrations/" + migration)
	lockMust(t, err)
	_, err = conn.Exec(ctx, string(definition))
	lockMust(t, err)
	var oldColumns int
	lockMust(t, conn.QueryRow(ctx, `SELECT count(*) FROM information_schema.columns WHERE table_name='delivery_changesets'
		AND column_name IN ('state','pull_merge_intent')`).Scan(&oldColumns))
	if oldColumns != 0 {
		t.Fatalf("found %d legacy columns", oldColumns)
	}
	stored, err := store.Get(ctx, "org", c.ID)
	lockMust(t, err)
	got, err := json.Marshal(stored.Changeset)
	lockMust(t, err)
	if string(got) != string(state) {
		t.Fatalf("migrated changeset = %s, want %s", got, state)
	}
	gotIntent, err := store.PullMergeIntent(ctx, "org", c.ID)
	lockMust(t, err)
	got, err = json.Marshal(gotIntent)
	lockMust(t, err)
	if string(got) != string(intentJSON) {
		t.Fatalf("migrated intent = %s, want %s", got, intentJSON)
	}
	items, counts, err := store.List(ctx, "org", delivery.ListFilter{Kind: "pr", State: "open", Reviewer: "reviewer", Status: delivery.LifecycleReadyToMerge, Query: "LEGACY"}, 1, 0)
	lockMust(t, err)
	if counts.Total != 1 || len(items) != 1 || items[0].Changeset.ID != c.ID {
		t.Fatalf("combined filters returned %d, %+v", counts.Total, items)
	}
	draft, err := store.Get(ctx, "org", "draft")
	lockMust(t, err)
	object, raw := marshalledChangesetObject(t, draft.Changeset)
	requireChangesetJSONArrays(t, "legacy draft", object, raw, [5]int{})
}
