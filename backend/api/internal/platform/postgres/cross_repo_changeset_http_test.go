package postgres

import (
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/easyhaloo/agentforge/backend/api/internal/delivery"
	"github.com/easyhaloo/agentforge/backend/api/internal/identity"
	"github.com/easyhaloo/agentforge/backend/api/internal/platform/httpserver"
)

type crossRepoFixture struct {
	*lockHTTP
	repos        [2]crossRepoGit
	evidenceRoot string
}

type crossRepoGit struct{ slug, branch, work, bare, base, head string }

func crossGit(t *testing.T, dir string, args ...string) string {
	t.Helper()
	out, err := exec.CommandContext(t.Context(), "git", append([]string{"-C", dir, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false"}, args...)...).CombinedOutput()
	if err != nil {
		t.Fatalf("git %v in %s: %v\n%s", args, dir, err, out)
	}
	return strings.TrimSpace(string(out))
}

func (r crossRepoGit) push(t *testing.T, branch, file, text string) string {
	t.Helper()
	if crossGit(t, r.work, "symbolic-ref", "--short", "HEAD") != branch {
		crossGit(t, r.work, "checkout", branch)
	}
	lockMust(t, os.WriteFile(filepath.Join(r.work, file), []byte(text+"\n"), 0600))
	crossGit(t, r.work, "add", file)
	crossGit(t, r.work, "commit", "-m", text)
	crossGit(t, r.work, "push", r.bare, branch)
	return crossGit(t, r.bare, "rev-parse", "refs/heads/"+branch)
}

func newCrossRepoFixture(t *testing.T) *crossRepoFixture {
	t.Helper()
	fx := lockOpenStore(t, lockOptions{})
	h := newLockHTTP(t, fx, 0, "team/api", "team/web")
	git, err := delivery.NewLocalGitProvider(t.TempDir(), time.Minute)
	lockMust(t, err)
	evidence, err := delivery.NewLocalEvidenceStore(t.TempDir())
	lockMust(t, err)
	h.handler = httpserver.NewHandlerWithDependencies(httpserver.DeliveryDependencies{
		Identity: fx.store, CSRF: fx.store, AllowedOrigin: lockHTTPOrigin,
		Repository: fx.store, Catalog: fx.store, Locker: fx.store, Reviewers: fx.store,
		Git: git, Preview: git, Evaluator: delivery.GitDiffEvaluator{Git: git}, Evidence: evidence,
	})
	f := &crossRepoFixture{lockHTTP: h, evidenceRoot: evidence.Root, repos: [2]crossRepoGit{{slug: "team/api", branch: "main"}, {slug: "team/web", branch: "release"}}}
	for i := range f.repos {
		r := &f.repos[i]
		r.work = t.TempDir()
		r.bare = filepath.Join(git.Root, h.organizationID, r.slug)
		crossGit(t, r.work, "init", "--bare", "-b", r.branch, r.bare)
		crossGit(t, r.work, "init", "-b", r.branch)
		r.base = r.push(t, r.branch, "contract.txt", "base "+r.slug)
		crossGit(t, r.work, "checkout", "-b", "topic")
		r.head = r.push(t, "topic", "contract.txt", "reviewed "+r.slug)
	}
	return f
}

func (f *lockHTTP) request(t *testing.T, method, suffix, body string, want int) []byte {
	t.Helper()
	resp := f.do(t.Context(), method, f.changesetsPath()+suffix, body)
	if resp.Code != want {
		t.Fatalf("%s /changesets%s returned %d, want %v: %s", method, suffix, resp.Code, want, resp.Body)
	}
	return resp.Body.Bytes()
}

type crossTarget struct {
	Repository string `json:"repository"`
	Base       string `json:"base_branch,omitempty"`
	Source     string `json:"source_branch,omitempty"`
	Expected   string `json:"expected_head_sha,omitempty"`
}

func (r crossRepoGit) target() crossTarget { return crossTarget{r.slug, r.branch, "topic", r.head} }
func crossCreateBody(t *testing.T, draft bool, targets ...crossTarget) string {
	t.Helper()
	b, err := json.Marshal(map[string]any{"title": "Ship API and web", "description": "One coordinated change", "draft": draft, "targets": targets})
	lockMust(t, err)
	return string(b)
}

type crossSnapshot struct {
	Repository string `json:"repository"`
	Ref        string `json:"ref"`
	Base       string `json:"base_sha"`
	Head       string `json:"commit_sha"`
	Parent     string `json:"parent_sha"`
}
type crossRevision struct {
	ID      string          `json:"id"`
	Targets []crossSnapshot `json:"targets"`
}
type crossResult struct {
	Repository string `json:"repository"`
	TargetRef  string `json:"target_ref"`
	SHA        string `json:"merge_commit_sha"`
}
type crossStored struct {
	Status    string `json:"status"`
	Changeset struct {
		ID          string                `json:"id"`
		Description string                `json:"description"`
		Draft       bool                  `json:"draft"`
		Pull        *delivery.PullRequest `json:"pull_request"`
		Targets     []crossTarget         `json:"targets"`
		Revisions   []crossRevision       `json:"revisions"`
		Evaluations []delivery.Evaluation `json:"evaluations"`
		Evidence    []delivery.Evidence   `json:"evidence"`
		Reviews     []delivery.Review     `json:"reviews"`
		Audit       []delivery.AuditEvent `json:"audit"`
		Merge       *struct {
			Revision string        `json:"revision_id"`
			Targets  []crossResult `json:"targets"`
		} `json:"merge"`
	} `json:"changeset"`
}

func crossDecode(t *testing.T, b []byte) crossStored {
	t.Helper()
	var v crossStored
	lockMust(t, json.Unmarshal(b, &v))
	return v
}
func (f *crossRepoFixture) create(t *testing.T, draft bool, targets ...crossTarget) string {
	t.Helper()
	id := crossDecode(t, f.request(t, "POST", "", crossCreateBody(t, draft, targets...), 201)).Changeset.ID
	if id == "" {
		t.Fatal("create returned no changeset id")
	}
	return "/" + id
}
func (f *crossRepoFixture) reviewer(t *testing.T) *lockHTTP {
	t.Helper()
	reviewer := *f.lockHTTP
	reviewer.userID = f.userID + "-reviewer"
	store, ctx := f.fx.store, f.fx.ctx
	slugInsertUser(t, ctx, store, reviewer.userID)
	t.Cleanup(func() {
		_, err := store.pool.Exec(ctx, "DELETE FROM users WHERE id=$1", reviewer.userID)
		lockMust(t, err)
	})
	slugInsertMember(t, ctx, store, f.organizationID, reviewer.userID, "member", "active")
	credentials, err := identity.GenerateCredentials()
	lockMust(t, err)
	reviewer.credentials = credentials
	_, err = store.CreateSession(ctx, reviewer.userID, credentials.SessionToken, credentials.CSRFToken, time.Now().Add(time.Hour))
	lockMust(t, err)
	return &reviewer
}

func (f *crossRepoFixture) approve(t *testing.T, path string) {
	t.Helper()
	c := crossDecode(t, f.request(t, "POST", path+"/evaluations", "{}", 200)).Changeset
	if len(c.Evaluations) != 1 || c.Evaluations[0].Status != delivery.EvaluationPassed || len(c.Evidence) != 1 || c.Evidence[0].Status != delivery.EvidenceActive || c.Evidence[0].EvaluationID != c.Evaluations[0].ID || c.Evidence[0].SHA256 == "" {
		t.Fatalf("passing joint evaluation: %+v, evidence: %+v", c.Evaluations, c.Evidence)
	}
	reviewer := f.reviewer(t)
	assigned := crossDecode(t, f.request(t, "POST", path+"/reviews", fmt.Sprintf(`{"reviewer_id":%q}`, reviewer.userID), 201)).Changeset.Reviews
	if len(assigned) != 1 {
		t.Fatalf("assigned reviews: %+v", assigned)
	}
	reviewer.request(t, "POST", path+"/reviews/"+string(assigned[0].ID)+"/decision", `{"approved":true}`, 200)
}

func TestCrossRepoChangesetSecondaryWhitespaceBlocksApprovalAndMerge(t *testing.T) {
	f := newCrossRepoFixture(t)
	a, b := f.repos[0], f.repos[1]
	b.head = b.push(t, "topic", "bad.txt", "trailing space ")
	path := f.create(t, false, a.target(), b.target())
	c := crossDecode(t, f.request(t, "POST", path+"/evaluations", "{}", 200)).Changeset
	if len(c.Evaluations) != 1 || c.Evaluations[0].Status != delivery.EvaluationFailed || len(c.Evidence) != 0 {
		t.Fatalf("failed joint evaluation: %+v, evidence: %+v", c.Evaluations, c.Evidence)
	}
	// Failed evaluations retain the diagnostic artifact without attaching passing evidence.
	files, err := filepath.Glob(filepath.Join(f.evidenceRoot, "*", "*", "*.json"))
	lockMust(t, err)
	if len(files) != 1 {
		t.Fatalf("expected one aggregate evaluation report, got %v", files)
	}
	raw, err := os.ReadFile(files[0])
	lockMust(t, err)
	var results []struct {
		Repository string
		Passed     bool
		Report     []byte
	}
	lockMust(t, json.Unmarshal(raw, &results))
	if len(results) != 2 || results[0].Repository != a.slug || !results[0].Passed || results[1].Repository != b.slug || results[1].Passed || !strings.Contains(string(results[1].Report), "bad.txt:1: trailing whitespace") {
		t.Fatalf("per-repository Git diff results: %s", raw)
	}
	reviewer := f.reviewer(t)
	rejected := f.request(t, "POST", path+"/reviews", fmt.Sprintf(`{"reviewer_id":%q}`, reviewer.userID), 409)
	if !strings.Contains(string(rejected), delivery.ErrEvidenceRequired.Error()) {
		t.Fatalf("expected evidence gate to block review: %s", rejected)
	}
	rejected = f.request(t, "POST", path+"/merge", "{}", 409)
	if !strings.Contains(string(rejected), delivery.ErrEvaluationRequired.Error()) {
		t.Fatalf("expected evaluation gate to block merge: %s", rejected)
	}
	stored := crossDecode(t, f.request(t, "GET", path, "", 200))
	if stored.Status != "evaluation_failed" || len(stored.Changeset.Reviews) != 0 || stored.Changeset.Merge != nil {
		t.Fatalf("unexpected state after rejection: %+v", stored)
	}
	for _, r := range f.repos {
		if tip := crossGit(t, r.bare, "rev-parse", r.branch); tip != r.base {
			t.Errorf("%s/%s advanced from %s to %s", r.slug, r.branch, r.base, tip)
		}
	}
}

func TestCrossRepoChangesetCreateAndFilter(t *testing.T) {
	f := newCrossRepoFixture(t)
	a, b := f.repos[0].target(), f.repos[1].target()
	for _, tc := range []struct {
		name  string
		input []crossTarget
		want  int
	}{
		{"empty", []crossTarget{}, 400},
		{"duplicate", []crossTarget{a, a}, 400},
		{"unregistered secondary", []crossTarget{a, {Repository: "team/absent", Base: b.Base, Source: b.Source}}, 422},
		{"missing secondary source", []crossTarget{a, {Repository: b.Repository, Base: b.Base, Source: "absent"}}, 422},
		{"missing secondary base", []crossTarget{a, {Repository: b.Repository, Base: "absent", Source: b.Source}}, 422},
		{"stale secondary head", []crossTarget{a, {Repository: b.Repository, Base: b.Base, Source: b.Source, Expected: f.repos[1].base}}, 409},
	} {
		t.Run(tc.name, func(t *testing.T) { f.request(t, "POST", "", crossCreateBody(t, false, tc.input...), tc.want) })
	}
	// Omitting expected_head_sha is valid, including when a single target is supplied.
	a.Expected = ""
	single := f.create(t, true, a)
	c := crossDecode(t, f.request(t, "GET", single, "", 200)).Changeset
	if c.Pull != nil || !c.Draft || c.Description != "One coordinated change" || len(c.Targets) != 1 || c.Targets[0].Repository != a.Repository || len(c.Revisions) != 1 || len(c.Revisions[0].Targets) != 1 || c.Revisions[0].Targets[0].Head != f.repos[0].head {
		t.Fatalf("one-target changeset: %+v", c)
	}
	joint := f.create(t, false, a, b)
	for _, q := range []struct {
		query string
		want  []string
	}{{"", []string{single, joint}}, {"?kind=changeset&repository=team%2Fweb", []string{joint}}} {
		var list struct {
			Items []crossStored
			Total int
		}
		lockMust(t, json.Unmarshal(f.request(t, "GET", q.query, "", 200), &list))
		var ids []string
		for _, item := range list.Items {
			id := "/" + item.Changeset.ID
			ids = append(ids, id)
			if id == joint {
				targets := item.Changeset.Targets
				if len(targets) != 2 || targets[0].Repository != a.Repository || targets[1].Repository != b.Repository || targets[1].Base != b.Base {
					t.Fatalf("joint changeset list targets: %+v", targets)
				}
			}
		}
		slices.Sort(ids)
		slices.Sort(q.want)
		if list.Total != len(q.want) || !slices.Equal(ids, q.want) {
			t.Fatalf("list %q total=%d ids=%v, want %v", q.query, list.Total, ids, q.want)
		}
	}
}

type crossComparison struct {
	Targets []struct {
		crossTarget
		BaseSHA   string `json:"base_sha"`
		HeadSHA   string `json:"head_sha"`
		Patch     string
		Commits   []delivery.RepositoryCommit
		Truncated *bool `json:"commits_truncated"`
	}
}

func TestCrossRepoChangesetDefaultAndEqualBranches(t *testing.T) {
	f := newCrossRepoFixture(t)
	r := f.repos[1]
	lockMust(t, f.fx.store.SetRepositoryDefaultBranch(t.Context(), f.organizationID, r.slug, r.branch, "main", func() error {
		return exec.CommandContext(t.Context(), "git", "-C", r.bare, "show-ref", "--verify", "--quiet", "refs/heads/"+r.branch).Run()
	}))
	for _, tc := range []struct {
		name, base, source                                string
		wantBase, wantSource, baseSHA, headSHA, parentSHA string
	}{
		{"both omitted", "", "", r.branch, r.branch, r.base, r.base, ""},
		{"base omitted", "", "topic", r.branch, "topic", r.base, r.head, r.base},
		{"source omitted", "topic", "", "topic", r.branch, r.head, r.base, ""},
		{"explicitly equal", "topic", "topic", "topic", "topic", r.head, r.head, r.base},
	} {
		t.Run(tc.name, func(t *testing.T) {
			path := f.create(t, false, crossTarget{Repository: r.slug, Base: tc.base, Source: tc.source})
			c := crossDecode(t, f.request(t, "GET", path, "", 200)).Changeset
			if len(c.Targets) != 1 || c.Targets[0].Base != tc.wantBase || c.Targets[0].Source != tc.wantSource {
				t.Fatalf("stored targets %+v, want %s <- %s", c.Targets, tc.wantBase, tc.wantSource)
			}
			if len(c.Revisions) != 1 || len(c.Revisions[0].Targets) != 1 {
				t.Fatalf("expected one pinned target: %+v", c.Revisions)
			}
			want := crossSnapshot{Repository: r.slug, Ref: tc.wantSource, Base: tc.baseSHA, Head: tc.headSHA, Parent: tc.parentSHA}
			if got := c.Revisions[0].Targets[0]; got != want {
				t.Fatalf("stored snapshot %+v, want %+v", got, want)
			}
			var cmp crossComparison
			lockMust(t, json.Unmarshal(f.request(t, "GET", path+"/comparison", "", 200), &cmp))
			if len(cmp.Targets) != 1 {
				t.Fatalf("unexpected comparison targets: %+v", cmp.Targets)
			}
			got := cmp.Targets[0]
			if got.BaseSHA != tc.baseSHA || got.HeadSHA != tc.headSHA {
				t.Fatalf("comparison base/head %s/%s, want %s/%s", got.BaseSHA, got.HeadSHA, tc.baseSHA, tc.headSHA)
			}
			if tc.baseSHA == tc.headSHA && (got.Patch != "" || got.Commits == nil || len(got.Commits) != 0 || got.Truncated == nil || *got.Truncated) {
				t.Fatalf("same-branch comparison should be empty: %+v", got)
			}
		})
	}
}

func TestCrossRepoReadyAndExplicitRefreshAtSameSHA(t *testing.T) {
	f := newCrossRepoFixture(t)
	path := f.create(t, true, f.repos[0].target(), f.repos[1].target())
	ready := crossDecode(t, f.request(t, "POST", path+"/state", `{"action":"ready"}`, 200)).Changeset
	if ready.Draft {
		t.Fatal("changeset remained in draft after ready")
	}
	f.approve(t, path)
	got := crossDecode(t, f.request(t, "POST", path+"/revisions", `{"targets":[{"repository":"team/web","ref":"topic"}]}`, 200)).Changeset
	if len(got.Revisions) != 2 || got.Revisions[0].ID == got.Revisions[1].ID || !slices.Equal(got.Revisions[0].Targets, got.Revisions[1].Targets) || got.Evidence[0].Status != delivery.EvidenceStale || got.Reviews[0].Status != delivery.ReviewStale {
		t.Fatalf("explicit refresh at unchanged SHA: %+v", got)
	}
}

func TestCrossRepoChangesetPinnedComparisonAndPartialRefresh(t *testing.T) {
	f := newCrossRepoFixture(t)
	a, b := f.repos[0], f.repos[1]
	path := f.create(t, false, a.target(), b.target())
	f.approve(t, path)
	for _, r := range f.repos {
		r.push(t, "topic", "unreviewed.txt", "later "+r.slug)
		r.push(t, r.branch, "base-only.txt", "later base "+r.slug)
	}
	var cmp crossComparison
	lockMust(t, json.Unmarshal(f.request(t, "GET", path+"/comparison", "", 200), &cmp))
	if len(cmp.Targets) != 2 {
		t.Fatalf("comparison targets: %+v", cmp.Targets)
	}
	for i, r := range f.repos {
		got := cmp.Targets[i]
		if got.Repository != r.slug || got.Base != r.branch || got.Source != "topic" || got.BaseSHA != r.base || got.HeadSHA != r.head || !strings.Contains(got.Patch, "+reviewed "+r.slug) || strings.Contains(got.Patch, "later") || len(got.Commits) != 1 || got.Commits[0].SHA != r.head || got.Truncated == nil || *got.Truncated {
			t.Fatalf("pinned comparison for %s: %+v", r.slug, got)
		}
	}
	f.request(t, "POST", path+"/revisions", `{"targets":[{"repository":"team/web","ref":"topic"}]}`, 200)
	c := crossDecode(t, f.request(t, "GET", path, "", 200)).Changeset
	if len(c.Revisions) != 2 || c.Revisions[0].ID == "" || c.Revisions[1].ID == "" || c.Revisions[0].ID == c.Revisions[1].ID {
		t.Fatalf("expected two different revisions: %+v", c.Revisions)
	}
	for i, rev := range c.Revisions {
		if len(rev.Targets) != 2 {
			t.Fatalf("revision %d snapshots: %+v", i, rev)
		}
		for j, r := range f.repos {
			wantBase, wantHead, wantParent := r.base, r.head, r.base
			if i == 1 && j == 1 {
				wantBase = crossGit(t, b.bare, "rev-parse", b.branch)
				wantHead = crossGit(t, b.bare, "rev-parse", "topic")
				wantParent = b.head
			}
			got := rev.Targets[j]
			if got.Repository != r.slug || strings.TrimPrefix(got.Ref, "refs/heads/") != "topic" || got.Base != wantBase || got.Head != wantHead || got.Parent != wantParent {
				t.Fatalf("revision %d repo %s: %+v, want base/head/parent %s/%s/%s", i, r.slug, got, wantBase, wantHead, wantParent)
			}
		}
	}
	old := delivery.ID(c.Revisions[0].ID)
	if len(c.Evidence) != 1 || c.Evidence[0].RevisionID != old || c.Evidence[0].Status != delivery.EvidenceStale || len(c.Reviews) != 1 || c.Reviews[0].RevisionID != old || c.Reviews[0].Status != delivery.ReviewStale {
		t.Fatalf("old revision %s: evidence=%+v reviews=%+v", old, c.Evidence, c.Reviews)
	}
	failure := f.request(t, "POST", path+"/merge", `{}`, 409)
	if !strings.Contains(string(failure), delivery.ErrEvaluationRequired.Error()) {
		t.Fatalf("expected the current revision's evaluation gate: %s", failure)
	}
}

func TestCrossRepoChangesetMerge(t *testing.T) {
	for _, tc := range []struct {
		name     string
		conflict bool
	}{{"later repository conflicts", true}, {"record both merges", false}} {
		t.Run(tc.name, func(t *testing.T) {
			f := newCrossRepoFixture(t)
			a, b := &f.repos[0], &f.repos[1]
			if tc.conflict {
				b.base = b.push(t, b.branch, "contract.txt", "conflicting base edit")
			}
			path := f.create(t, false, a.target(), b.target())
			f.approve(t, path)
			if tc.conflict {
				failure := f.request(t, "POST", path+"/merge", `{}`, 409)
				if !strings.Contains(string(failure), b.slug) {
					t.Fatalf("conflict should identify %s: %s", b.slug, failure)
				}
				c := crossDecode(t, f.request(t, "GET", path, "", 200)).Changeset
				if c.Merge != nil {
					t.Fatalf("rejected merge persisted: %+v", c.Merge)
				}
				for _, event := range c.Audit {
					if event.Operation == "merge.completed" || event.Operation == "merge.target_completed" {
						t.Fatalf("rejected merge recorded success: %+v", event)
					}
				}
				for _, r := range f.repos {
					if got := crossGit(t, r.bare, "rev-parse", r.branch); got != r.base {
						t.Errorf("%s/%s advanced from %s to %s", r.slug, r.branch, r.base, got)
					}
				}
				return
			}
			merged := f.request(t, "POST", path+"/merge", `{}`, 200)
			for _, raw := range [][]byte{merged, f.request(t, "GET", path, "", 200)} {
				stored := crossDecode(t, raw)
				c := stored.Changeset
				if stored.Status != "merged" || c.Merge == nil || len(c.Revisions) != 1 || c.Merge.Revision != c.Revisions[0].ID || len(c.Merge.Targets) != 2 {
					t.Fatalf("unexpected merged changeset: %s", raw)
				}
				for i, r := range f.repos {
					tip := crossGit(t, r.bare, "rev-parse", r.branch)
					got := c.Merge.Targets[i]
					if tip == r.base || got.Repository != r.slug || strings.TrimPrefix(got.TargetRef, "refs/heads/") != r.branch || got.SHA != tip {
						t.Fatalf("merge target %+v, want %s/%s at %s", got, r.slug, r.branch, tip)
					}
					crossGit(t, r.bare, "merge-base", "--is-ancestor", r.head, tip)
					if !slices.ContainsFunc(c.Audit, func(event delivery.AuditEvent) bool {
						return event.Operation == "merge.target_completed" && string(event.TargetID) == r.slug && event.Actor == f.userID && event.Outcome == tip
					}) {
						t.Errorf("audit missing merge of %s at %s: %+v", r.slug, tip, c.Audit)
					}
				}
			}
		})
	}
}
