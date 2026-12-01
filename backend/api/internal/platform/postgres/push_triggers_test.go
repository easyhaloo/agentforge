package postgres

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/easyhaloo/agentforge/backend/api/internal/delivery"
	"github.com/easyhaloo/agentforge/backend/api/internal/pipeline"
	"github.com/easyhaloo/agentforge/backend/api/internal/platform/httpserver"
)

func TestPushTriggersCaptureAndDispatch(t *testing.T) {
	ctx := t.Context()
	s, h, git, sha, _ := integrationFixture(t)
	org, repo := h.organizationID, "team/repo"
	h.handler = httpserver.NewHandlerWithDependencies(httpserver.DeliveryDependencies{
		Identity: s, CSRF: s, Pipelines: s, AllowedOrigin: lockHTTPOrigin,
	})
	v, err := s.PipelineVersion(ctx, org, "p", 1)
	lockMust(t, err)
	_, err = s.CreateRepositoryPipeline(ctx, org, "push-ci", h.userID, repo, &v.Definition)
	lockMust(t, err)
	_, err = s.ChangePipeline(ctx, org, "push-ci", h.userID, "publish", 1, &v.Definition)
	lockMust(t, err)
	path := "/api/v1/organizations/" + org + "/pipelines/push-ci/triggers"
	call := func(method, suffix, body string, status int) []byte {
		t.Helper()
		res := h.do(ctx, method, path+suffix, body)
		if res.Code != status {
			t.Fatalf("%s %s: got %d, want %d: %s", method, path+suffix, res.Code, status, res.Body)
		}
		return res.Body.Bytes()
	}
	for _, body := range []string{
		`{"kind":"push","version":1,"branch_pattern":"../escape"}`,
		`{"kind":"push","version":1,"branchPattern":"main"}`,
		`{"kind":"push","version":1,"everySeconds":60}`,
		`{"kind":"push","version":1,"tagPattern":"v*"}`,
		`{"kind":"changeset_revision","version":1,"branch_pattern":"main"}`,
	} {
		call(http.MethodPost, "", body, 400)
	}
	var binding pipeline.TriggerBinding
	lockMust(t, json.Unmarshal(call(http.MethodPost, "", `{"kind":"push","version":1}`, 201), &binding))
	if binding.Kind != "push" || binding.BranchPattern != "*" {
		t.Fatalf("default push binding: %+v", binding)
	}
	call(http.MethodPost, "", `{"kind":"push","version":1,"branch_pattern":"main"}`, 409)
	call(http.MethodDelete, "/"+binding.ID, "", 204)
	lockMust(t, json.Unmarshal(call(http.MethodPost, "", `{"kind":"push","version":1,"branch_pattern":"feat/*"}`, 201), &binding))
	var listed struct{ Items []pipeline.TriggerBinding }
	lockMust(t, json.Unmarshal(call(http.MethodGet, "", "", 200), &listed))
	if len(listed.Items) != 1 || listed.Items[0] != binding || binding.BranchPattern != "feat/*" {
		t.Fatalf("listed bindings = %+v, created = %+v", listed.Items, binding)
	}

	_, err = s.Create(ctx, org, &delivery.Changeset{ID: "push-isolation", Title: "Push isolation", Repository: repo, Revisions: []delivery.Revision{{ID: "r1", CommitSHA: sha}}})
	lockMust(t, err)
	base, err := git.ResolveRevision(ctx, org, repo, "main")
	lockMust(t, err)
	zero := strings.Repeat("0", len(sha))
	ref := "refs/heads/feat/topic"
	for _, update := range []struct{ org, repo, id, ref, before, sha string }{
		{org, repo, "receive-1", ref, zero, sha},
		{org, repo, "receive-1", ref, zero, sha}, // journal replay
		{org, repo, "receive-1", "refs/heads/feat/other", base.CommitSHA, sha},
		{org, repo, "receive-2", ref, zero, sha}, // distinct push to the same SHA
		{org, repo, "ignored", "refs/heads/main", zero, sha},
		{org, repo, "ignored", "refs/tags/feat/topic", zero, sha},
		{org, repo, "ignored", ref, sha, zero},
		{org, repo, "ignored", ref, sha, sha},
		{"another-org", repo, "ignored", ref, zero, sha},
		{org, "team/other", "ignored", ref, zero, sha},
	} {
		lockMust(t, s.EnqueuePushRuns(ctx, update.org, update.repo, update.id, update.ref, update.before, update.sha))
	}
	assertCount := func(query string, want int) {
		t.Helper()
		var got int
		lockMust(t, s.pool.QueryRow(ctx, query).Scan(&got))
		if got != want {
			t.Fatalf("%s = %d, want %d", query, got, want)
		}
	}
	assertCount(`SELECT count(*) FROM pipeline_trigger_events`, 3)
	for range 3 {
		lockMust(t, s.AdvanceTriggers(ctx))
	}
	assertCount(`SELECT count(*) FROM pipeline_trigger_events WHERE outcome='queued'`, 3)
	var runID string
	lockMust(t, s.pool.QueryRow(ctx, `SELECT run_id FROM pipeline_trigger_events WHERE source->>'pushId'='receive-1' AND source->>'ref'=$1`, ref).Scan(&runID))
	run, err := s.GetRun(ctx, org, runID)
	lockMust(t, err)
	src := run.Trigger
	if src == nil || src.Kind != "push" || src.Repository != repo || src.BindingID != binding.ID || src.Ref != ref || src.Branch != "feat/topic" || src.BeforeSHA != zero || src.SHA != sha {
		t.Fatalf("incorrect push run source: %+v", src)
	}

	lockMust(t, s.EnqueuePushRuns(ctx, org, repo, "stale", ref, base.CommitSHA, sha))
	_, err = s.pool.Exec(ctx, `UPDATE pipeline_trigger_bindings SET branch_pattern='main' WHERE id=$1`, binding.ID)
	lockMust(t, err)
	lockMust(t, s.AdvanceTriggers(ctx))
	assertCount(`SELECT count(*) FROM pipeline_trigger_events WHERE outcome='skipped' AND run_id IS NULL`, 1)
	_, err = s.pool.Exec(ctx, `UPDATE delivery_repositories SET actions_disabled=true WHERE organization_id=$1 AND slug=$2`, org, repo)
	lockMust(t, err)
	lockMust(t, s.EnqueuePushRuns(ctx, org, repo, "actions-off", "refs/heads/main", base.CommitSHA, sha))
	assertCount(`SELECT count(*) FROM pipeline_trigger_events`, 4)
}
