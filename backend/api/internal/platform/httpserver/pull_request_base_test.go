package httpserver

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/easyhaloo/agentforge/backend/api/internal/delivery"
	"github.com/easyhaloo/agentforge/backend/api/internal/platform/postgres"
)

func TestChangePullRequestBasePostgres(t *testing.T) {
	databaseURL := os.Getenv("DATABASE_URL")
	if databaseURL == "" {
		t.Skip("DATABASE_URL is not configured")
	}
	ctx := t.Context()
	store, err := postgres.Open(ctx, databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(store.Close)
	org := fmt.Sprintf("pr-base-test-%d", time.Now().UnixNano())
	author := org + "-author"
	if _, err := store.Pool().Exec(ctx, "INSERT INTO organizations (id, name) VALUES ($1, $1)", org); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if _, err := store.Pool().Exec(cleanup, "DELETE FROM organizations WHERE id=$1", org); err != nil {
			t.Errorf("clean up test organization: %v", err)
		}
		if _, err := store.Pool().Exec(cleanup, "DELETE FROM users WHERE id=$1", author); err != nil {
			t.Errorf("clean up test user: %v", err)
		}
	})
	if _, err := store.Pool().Exec(ctx, "INSERT INTO users (id, display_name) VALUES ($1, $1)", author); err != nil {
		t.Fatal(err)
	}

	const repo = "owner/repo"
	if _, err := store.RegisterRepository(ctx, delivery.RepositoryMetadata{OrganizationID: org, Slug: repo, DefaultBranch: "main", CreatedBy: author}); err != nil {
		t.Fatal(err)
	}
	root, source := t.TempDir(), t.TempDir()
	runGitHTTPTest(t, source, nil, "init", "-b", "main")
	runGitHTTPTest(t, source, nil, "commit", "--allow-empty", "-m", "Main")
	mainSHA := runGitHTTPTest(t, source, nil, "rev-parse", "HEAD")
	runGitHTTPTest(t, source, nil, "switch", "-c", "release/v1")
	runGitHTTPTest(t, source, nil, "commit", "--allow-empty", "-m", "Release")
	baseSHA := runGitHTTPTest(t, source, nil, "rev-parse", "HEAD")
	runGitHTTPTest(t, source, nil, "tag", "refs/heads/tag-only")
	runGitHTTPTest(t, source, nil, "switch", "-c", "topic", "main")
	runGitHTTPTest(t, source, nil, "commit", "--allow-empty", "-m", "Topic")
	headSHA := runGitHTTPTest(t, source, nil, "rev-parse", "HEAD")
	runGitHTTPTest(t, root, nil, "clone", "--bare", source, filepath.Join(root, org, repo))
	git, err := delivery.NewLocalGitProvider(root, time.Minute)
	if err != nil {
		t.Fatal(err)
	}

	for _, tc := range []struct {
		name, role, user, state, branch string
		version                         int64
		status                          int
	}{
		{"author edits open", "member", author, "open", "release/v1", 1, 200},
		{"author edits legacy revision", "member", author, "legacy", "release/v1", 1, 200},
		{"owner edits draft", "owner", "other", "draft", "release/v1", 1, 200},
		{"admin edits open", "admin", "other", "open", "release/v1", 1, 200},
		{"same base", "member", author, "open", "main", 1, 200},
		{"stale same base", "member", author, "open", "main", 2, 409},
		{"unknown branch", "member", author, "open", "missing", 1, 422},
		{"tag is not a branch", "member", author, "open", "tag-only", 1, 422},
		{"source is not a base", "member", author, "open", "topic", 1, 400},
		{"invalid branch", "member", author, "open", "main~1", 1, 400},
		{"invalid version", "member", author, "open", "main", 0, 400},
		{"non-author member", "member", "other", "open", "release/v1", 1, 403},
		{"viewer author", "viewer", author, "open", "release/v1", 1, 403},
		{"closed", "admin", "other", "closed", "release/v1", 1, 409},
		{"merged", "admin", "other", "merged", "release/v1", 1, 409},
		{"non-PR", "member", author, "", "release/v1", 1, 400},
		{"non-native", "member", author, "non-native", "release/v1", 1, 422},
	} {
		t.Run(tc.name, func(t *testing.T) {
			now := time.Now().UTC().Truncate(time.Microsecond)
			id := delivery.ID(strings.ReplaceAll(tc.name, " ", "-"))
			c, err := delivery.NewChangeset(id, repo, "Original", author, now)
			if err != nil {
				t.Fatal(err)
			}
			initialBaseSHA := mainSHA
			if tc.state == "legacy" {
				initialBaseSHA = ""
			}
			if tc.state != "" {
				c.PullRequest = &delivery.PullRequest{BaseBranch: "main", SourceBranch: "topic", Draft: tc.state == "draft"}
				if err := c.AddPullRequestRevision("initial", delivery.GitRevision{CommitSHA: headSHA, ParentSHA: mainSHA}, mainSHA, author, now); err != nil {
					t.Fatal(err)
				}
				c.Revisions[0].BaseSHA = initialBaseSHA
				c.Evaluations = []delivery.Evaluation{{ID: "eval", RevisionID: "initial", BaseSHA: mainSHA, Status: delivery.EvaluationPassed, CreatedAt: now}}
				c.Evidence = []delivery.Evidence{{ID: "evidence", RevisionID: "initial", EvaluationID: "eval", Status: delivery.EvidenceActive, CreatedAt: now}}
				c.Reviews = []delivery.Review{{ID: "review", RevisionID: "initial", Status: delivery.ReviewApproved, CreatedAt: now}}
				c.Closed = tc.state == "closed"
				if tc.state == "merged" {
					c.Merge = &delivery.Merge{ID: "merge", RevisionID: "initial", CreatedAt: now}
				}
			}
			created, err := store.Create(ctx, org, c)
			if err != nil {
				t.Fatal(err)
			}
			deps := DeliveryDependencies{Repository: store, Locker: store, Catalog: store, Git: git, CSRF: allowCSRF{},
				Identity: namedIdentity{user: tc.user, role: tc.role}, AllowedOrigin: "https://app.example.test"}
			if tc.state == "non-native" {
				deps.Git = lifecycleGit{}
			}
			path := "/api/v1/organizations/" + org + "/changesets/" + string(id) + "/pull-request/base"
			body := fmt.Sprintf(`{"base_branch":%q,"version":%d}`, tc.branch, tc.version)
			req := httptest.NewRequest(http.MethodPatch, path, strings.NewReader(body))
			addValidCSRFCookies(req)
			res := httptest.NewRecorder()
			NewHandlerWithDependencies(deps).ServeHTTP(res, req)
			if res.Code != tc.status {
				t.Fatalf("status = %d, want %d: %s", res.Code, tc.status, res.Body.String())
			}
			stored, err := store.Get(ctx, org, c.ID)
			if err != nil {
				t.Fatal(err)
			}
			if tc.status == http.StatusOK {
				var response storedChangesetResponse
				if err := json.Unmarshal(res.Body.Bytes(), &response); err != nil {
					t.Fatal(err)
				}
				if response.PullNumber == nil || created.PullNumber == nil || *response.PullNumber != *created.PullNumber ||
					response.Version != stored.Version || response.Status != string(stored.Changeset.Lifecycle()) ||
					!sameChangesetJSON(t, response.Changeset, stored.Changeset) {
					t.Fatalf("response lost pull identity or differs from stored changeset: %s", res.Body.String())
				}
			}
			if tc.status != http.StatusOK || tc.branch == "main" {
				if stored.Version != created.Version || len(stored.Changeset.Revisions) != len(c.Revisions) || len(stored.Changeset.Audit) != len(c.Audit) {
					t.Fatal("rejected or unchanged base modified the pull request")
				}
				return
			}

			updated := stored.Changeset
			current, _ := updated.CurrentRevision()
			if stored.Version != created.Version+1 || updated.ID != c.ID || updated.PullRequest.BaseBranch != tc.branch ||
				updated.PullRequest.SourceBranch != "topic" || updated.PullRequest.Draft != c.PullRequest.Draft ||
				len(updated.Revisions) != 2 || updated.Revisions[0].BaseSHA != initialBaseSHA || current.ID == "initial" ||
				current.CommitSHA != headSHA || current.ParentSHA != mainSHA || current.BaseSHA != baseSHA {
				t.Fatalf("unexpected base switch: %+v, current revision: %+v", updated, current)
			}
			if updated.Evidence[0].Status != delivery.EvidenceStale || updated.Reviews[0].Status != delivery.ReviewStale ||
				updated.Lifecycle() != delivery.LifecycleEvaluationPending ||
				(!updated.PullRequest.Draft && !errors.Is(updated.ValidateMerge(), delivery.ErrEvaluationRequired)) {
				t.Fatal("the previous revision still authorizes delivery")
			}
		})
	}
}
