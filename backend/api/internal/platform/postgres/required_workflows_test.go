package postgres

import (
	"encoding/json"
	"errors"
	"net/http"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/easyhaloo/agentforge/backend/api/internal/delivery"
	"github.com/easyhaloo/agentforge/backend/api/internal/githttp"
	"github.com/easyhaloo/agentforge/backend/api/internal/pipeline"
	"github.com/easyhaloo/agentforge/backend/api/internal/platform/httpserver"
)

func enableRequiredWorkflow(t *testing.T, s *Store, h *lockHTTP, rules []githttp.RefRule) {
	t.Helper()
	ctx, org := t.Context(), h.organizationID
	v, err := s.PipelineVersion(ctx, org, "p", 1)
	lockMust(t, err)
	_, err = s.CreateRepositoryPipeline(ctx, org, "required-ci", h.userID, rulesetTestRepo, &v.Definition)
	lockMust(t, err)
	_, err = s.ChangePipeline(ctx, org, "required-ci", h.userID, "publish", 1, nil)
	lockMust(t, err)
	if err := s.ValidateRequiredWorkflows(ctx, org, rulesetTestRepo, rules); !errors.Is(err, githttp.ErrIneligibleRequiredWorkflow) {
		t.Fatalf("workflow without a revision trigger was accepted: %v", err)
	}
	_, err = s.EnableWorkflowTrigger(ctx, org, "required-ci", h.userID, "changeset_revision", "", 1, 0)
	lockMust(t, err)
	lockMust(t, s.ValidateRequiredWorkflows(ctx, org, rulesetTestRepo, rules))
}

func TestRequiredWorkflowBlocksMergeUntilCurrentAutomaticRunPasses(t *testing.T) {
	ctx := t.Context()
	root := t.TempDir()
	s, h, git, previous, _ := integrationFixtureAt(t, root)
	org := h.organizationID
	h.handler = httpserver.NewHandlerWithDependencies(httpserver.DeliveryDependencies{
		Repository: s, Identity: s, CSRF: s, AllowedOrigin: lockHTTPOrigin, Catalog: s, Git: git, Locker: s, Runs: s,
	})
	checks := &githttp.RequiredWorkflows{PipelineIDs: []string{"required-ci"}, Strict: true}
	rule := githttp.RefRule{RequiredWorkflows: checks}
	enableRequiredWorkflow(t, s, h, []githttp.RefRule{rule})
	setMainMergeRuleset(t, s, org, rule)
	base, err := git.ResolveRevision(ctx, org, rulesetTestRepo, "refs/heads/main")
	lockMust(t, err)
	topic, err := git.ResolveRevision(ctx, org, rulesetTestRepo, "refs/heads/topic")
	lockMust(t, err)
	now := time.Now()
	c, err := delivery.NewChangeset("required-checks", rulesetTestRepo, "Required checks", h.userID, now)
	lockMust(t, err)
	c.PullRequest = &delivery.PullRequest{SourceBranch: "topic", BaseBranch: "main"}
	lockMust(t, c.AddPullRequestRevision("prior", delivery.GitRevision{CommitSHA: previous}, base.CommitSHA, h.userID, now))
	_, err = s.Create(ctx, org, c)
	lockMust(t, err)
	assertStatus := func(revision, status string) []delivery.CommitCheckRun {
		t.Helper()
		resp := h.do(ctx, http.MethodGet, h.changesetsPath()+"/"+string(c.ID)+"/pull-request/required-workflows", "")
		if resp.Code != http.StatusOK {
			t.Fatalf("get workflow statuses: %d %s", resp.Code, resp.Body)
		}
		var result struct {
			Revision string                           `json:"revision_id"`
			Checks   []githttp.RequiredWorkflowStatus `json:"checks"`
			Runs     []delivery.CommitCheckRun        `json:"runs"`
		}
		lockMust(t, json.Unmarshal(resp.Body.Bytes(), &result))
		if result.Revision != revision || len(result.Checks) != 1 || result.Checks[0].PipelineID != "required-ci" || result.Checks[0].Name != "build" || result.Checks[0].Status != status {
			t.Fatalf("expected %s on %s, got %+v", status, revision, result)
		}
		if status == "passed" || status == "failed" || status == "queued" {
			check := result.Checks[0]
			if check.RunID == "" || check.RunStatus == "" || check.CreatedAt == nil || (check.CompletedAt != nil) != (status != "queued") {
				t.Fatalf("invalid run metadata: %+v", check)
			}
		}
		return result.Runs
	}
	assertStatus("prior", "source_moved")
	finishCheck := func(expectedSource, outcome string) string {
		t.Helper()
		task, err := s.ClaimTask(ctx, registerTestRunner(t, s, org, pipeline.ContainerCheck))
		lockMust(t, err)
		if task == nil || task.PipelineID != "required-ci" {
			t.Fatalf("expected required-ci task, got %+v", task)
		}
		if expectedSource != "" {
			if task.Trigger == nil || task.Trigger.SHA != expectedSource {
				t.Fatalf("task was not bound to the expected checkout: %+v", task.Trigger)
			}
			_, cleanup, err := git.CheckoutRevision(ctx, org, rulesetTestRepo, expectedSource)
			lockMust(t, err)
			cleanup()
			task.CheckedSourceSHA = expectedSource
		}
		lockMust(t, s.FinishTask(ctx, *task, outcome, "tested"))
		return task.RunID
	}
	lockMust(t, s.AdvanceTriggers(ctx))
	finishCheck(previous, "succeeded")
	lockMust(t, c.AddPullRequestRevision("current", topic, base.CommitSHA, h.userID, now))
	approveRulesetTestRevision(t, c, h.userID, base.CommitSHA, "current")
	_, err = s.Update(ctx, org, c, 1)
	lockMust(t, err)
	_, err = s.CreateRun(ctx, org, "required-ci", 1, h.userID, nil)
	lockMust(t, err)
	finishCheck("", "succeeded")
	assertStatus("current", "waiting")

	merge := func() int {
		t.Helper()
		response := h.do(ctx, http.MethodPost, h.mergePath(string(c.ID)), `{"target_ref":"main"}`)
		if response.Code != 200 && !strings.Contains(response.Body.String(), "required-ci") {
			t.Fatalf("unexpected merge response: %d %s", response.Code, response.Body)
		}
		return response.Code
	}
	if merge() != http.StatusConflict {
		t.Fatal("a manual run or earlier revision authorized merging")
	}
	stillBase, err := git.ResolveRevision(ctx, org, rulesetTestRepo, "refs/heads/main")
	lockMust(t, err)
	if stillBase.CommitSHA != base.CommitSHA {
		t.Fatal("blocked merge changed target")
	}
	lockMust(t, s.AdvanceTriggers(ctx))
	assertStatus("current", "queued")
	finishCheck(topic.CommitSHA, "succeeded")
	runs := assertStatus("current", "passed")
	if len(runs) != 1 || !runs[0].Required || runs[0].Event != "changeset_revision" || runs[0].CompletedAt == nil {
		t.Fatalf("unexpected revision runs: %+v", runs)
	}
	_, err = s.RerunWorkflow(ctx, org, runs[0].RunID, h.userID)
	lockMust(t, err)
	finishCheck(topic.CommitSHA, "failed")
	runs = assertStatus("current", "passed")
	if len(runs) != 2 || runs[0].Event != "rerun" || runs[0].Status != "failed" {
		t.Fatalf("rerun was not attributed to the revision: %+v", runs)
	}
	summaries, err := s.CommitChecks(ctx, org, rulesetTestRepo, []string{base.CommitSHA, previous, topic.CommitSHA})
	lockMust(t, err)
	if len(summaries) != 2 || summaries[previous].Passed != 1 || summaries[topic.CommitSHA].Failed != 1 || summaries[topic.CommitSHA].Total != 1 {
		t.Fatalf("unexpected commit checks: %+v", summaries)
	}
	other, err := git.ResolveRevision(ctx, org, rulesetTestRepo, "refs/heads/other")
	lockMust(t, err)
	moveTarget := func(to, from string) {
		t.Helper()
		cmd := exec.CommandContext(ctx, "git", "-C", filepath.Join(root, org, rulesetTestRepo), "update-ref", "refs/heads/main", to, from)
		if output, err := cmd.CombinedOutput(); err != nil {
			t.Fatalf("move target branch: %v %s", err, output)
		}
	}
	moveTarget(other.CommitSHA, base.CommitSHA)
	assertStatus("current", "behind")
	moveTarget(base.CommitSHA, other.CommitSHA)
	revision, _ := c.CurrentRevision()
	if err := s.CheckRequiredWorkflows(ctx, org, c, revision, previous, map[string]bool{"required-ci": true}); !errors.Is(err, githttp.ErrRequiredWorkflows) {
		t.Fatalf("strict check accepted a different target commit: %v", err)
	}
	if merge() != http.StatusOK {
		t.Fatal("a successful automatic run for the current revision should allow merging")
	}
}
