package postgres

import (
	"testing"
	"time"

	"github.com/easyhaloo/agentforge/backend/api/internal/delivery"
	"github.com/easyhaloo/agentforge/backend/api/internal/githttp"
)

func TestProjectBranchPushAppendsOnlyToOpenTrackedChangesets(t *testing.T) {
	store, h, git, oldSHA, _ := integrationFixture(t)
	ctx := t.Context()
	org, repo := h.organizationID, "team/repo"
	now := time.Now().UTC()
	base, err := git.ResolveRevision(ctx, org, repo, "refs/heads/main")
	lockMust(t, err)
	tip, err := git.ResolveRevision(ctx, org, repo, "refs/heads/topic")
	lockMust(t, err)
	other := listFilterOrganization(t, ctx, store, "push-other")
	for _, tc := range []struct {
		id, org, repo, branch string
		pr, closed, merged    bool
	}{
		{"plain", org, repo, "topic", false, false, false},
		{"pr", org, repo, "topic", true, false, false},
		{"legacy-pr", org, repo, "topic", true, false, false},
		{"closed", org, repo, "topic", true, true, false},
		{"merged", org, repo, "topic", true, false, true},
		{"other-branch", org, repo, "other", false, false, false},
		{"other-repo", org, "team/other", "topic", false, false, false},
		{"other-org", other, repo, "topic", false, false, false},
	} {
		c, err := delivery.NewChangeset(delivery.ID(tc.id), tc.repo, tc.id, h.userID, now)
		lockMust(t, err)
		if tc.pr {
			c.PullRequest = &delivery.PullRequest{SourceBranch: tc.branch, BaseBranch: "main"}
			if tc.id == "legacy-pr" {
				c.PullRequest.BaseBranch = "deleted-base"
				lockMust(t, c.AddGitRevision("first", tc.branch, oldSHA, base.CommitSHA, h.userID, now))
			} else {
				lockMust(t, c.AddPullRequestRevision("first", delivery.GitRevision{CommitSHA: oldSHA}, base.CommitSHA, h.userID, now))
			}
		} else {
			c.SourceBranch = tc.branch
			lockMust(t, c.AddGitRevision("first", tc.branch, oldSHA, base.CommitSHA, h.userID, now))
		}
		if tc.closed {
			lockMust(t, c.CloseChangeset(h.userID, now))
		}
		if tc.merged {
			c.Merge = &delivery.Merge{ID: "merge", RevisionID: "first", Actor: h.userID, TargetRef: "main", CommitSHA: oldSHA, CreatedAt: now}
		}
		_, err = store.Create(ctx, tc.org, c)
		lockMust(t, err)
	}
	event := githttp.PushEvent{ID: "push", Organization: org, Repository: repo, Actor: h.userID, CreatedAt: now}
	update := githttp.RefUpdate{Ref: "refs/heads/topic", Old: oldSHA, New: tip.CommitSHA}
	lockMust(t, store.ProjectBranchPush(ctx, event, update, git))
	lockMust(t, store.ProjectBranchPush(ctx, event, update, git))
	event.ID, update.New = "out-of-order", oldSHA
	lockMust(t, store.ProjectBranchPush(ctx, event, update, git))
	for _, testOrg := range []string{org, other} {
		items, _, err := store.List(ctx, testOrg, delivery.ListFilter{}, 100, 0)
		lockMust(t, err)
		for _, item := range items {
			c := item.Changeset
			wantCount, wantSHA := 1, oldSHA
			if c.ID == "pr" || c.ID == "legacy-pr" || c.ID == "plain" {
				wantCount, wantSHA = 2, tip.CommitSHA
			}
			current, _ := c.CurrentRevision()
			if len(c.Revisions) != wantCount || current.CommitSHA != wantSHA || item.Version != int64(wantCount) {
				t.Fatalf("%s: revisions = %+v, version = %d", c.ID, c.Revisions, item.Version)
			}
			if c.ID == "pr" && current.BaseSHA != base.CommitSHA {
				t.Fatalf("PR base = %q, want %q", current.BaseSHA, base.CommitSHA)
			}
			if c.ID == "legacy-pr" && current.BaseSHA != "" {
				t.Fatalf("legacy PR base = %q, want an unpinned base", current.BaseSHA)
			}
		}
	}
}
