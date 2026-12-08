package httpserver

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"time"

	"github.com/easyhaloo/agentforge/backend/api/internal/delivery"
	"github.com/easyhaloo/agentforge/backend/api/internal/githttp"
)

// evaluateRevision runs the trusted evaluator once per immutable repository input.
// Only the aggregate result can authorize evidence for a joint revision.
func (d DeliveryDependencies) evaluateRevision(w http.ResponseWriter, r *http.Request, org string, c *delivery.Changeset, revision delivery.Revision, evaluationID string) (delivery.EvaluationResult, string, bool) {
	snapshots := revision.Targets
	if len(c.Targets) == 0 {
		if d.Catalog == nil {
			writeProblem(w, 503, "Repository catalog unavailable", "The target branch cannot be verified")
			return delivery.EvaluationResult{}, "", false
		}
		repositories, catalogErr := d.Catalog.ListRepositories(r.Context(), org)
		if catalogErr != nil {
			writeProblem(w, 503, "Repository catalog unavailable", "The target branch could not be loaded")
			return delivery.EvaluationResult{}, "", false
		}
		baseRef := ""
		for _, repository := range repositories {
			if repository.Slug == c.Repository {
				baseRef = repository.DefaultBranch
				break
			}
		}
		if baseRef == "" {
			writeProblem(w, 409, "Repository not registered", "Register this repository before evaluating changesets")
			return delivery.EvaluationResult{}, "", false
		}
		if pull := c.PullRequest; pull != nil {
			baseRef = "refs/heads/" + pull.BaseBranch
		}
		baseRevision, baseErr := d.Git.ResolveRevision(r.Context(), org, c.Repository, baseRef)
		if baseErr != nil {
			writeProblem(w, 409, "Target branch unavailable", "The registered default branch could not be resolved")
			return delivery.EvaluationResult{}, "", false
		}
		snapshots = []delivery.RevisionTarget{{Repository: c.Repository, BaseSHA: baseRevision.CommitSHA, CommitSHA: revision.CommitSHA}}
	}
	if len(snapshots) == 0 || len(c.Targets) > 0 && len(snapshots) != len(c.Targets) {
		writeProblem(w, 409, "Incomplete revision", "Refresh the target repositories before evaluation")
		return delivery.EvaluationResult{}, "", false
	}
	type targetResult struct {
		Repository string `json:"repository"`
		BaseSHA    string `json:"base_sha"`
		HeadSHA    string `json:"head_sha"`
		Passed     bool   `json:"passed"`
		Summary    string `json:"summary"`
		Report     []byte `json:"report,omitempty"`
	}
	reports := make([]targetResult, 0, len(snapshots))
	aggregate := delivery.EvaluationResult{Passed: true, Summary: "All target evaluations passed"}
	for i, s := range snapshots {
		job := delivery.EvaluationJob{ID: evaluationID, OrganizationID: org, ChangesetID: c.ID, RevisionID: revision.ID, Repository: s.Repository, BaseSHA: s.BaseSHA, RevisionSHA: s.CommitSHA}
		if len(c.Targets) > 0 {
			job.ID = fmt.Sprintf("%s-%d", evaluationID, i)
		}
		result, err := d.Evaluator.Evaluate(r.Context(), job)
		if result.JobID != job.ID || result.OrganizationID != job.OrganizationID || result.ChangesetID != job.ChangesetID || result.RevisionID != job.RevisionID || result.BaseSHA != job.BaseSHA || result.RevisionSHA != job.RevisionSHA {
			writeProblem(w, 502, "Invalid evaluation result", "The trusted evaluator returned a result that does not match the server-issued job identity and immutable revision")
			return delivery.EvaluationResult{}, "", false
		}
		result.Passed = result.Passed && err == nil
		if len(c.Targets) == 0 {
			return result, s.BaseSHA, true
		}
		if !result.Passed {
			aggregate.Passed = false
			aggregate.Summary = "Target evaluation failed: " + s.Repository
		}
		reports = append(reports, targetResult{s.Repository, s.BaseSHA, s.CommitSHA, result.Passed, result.Summary, result.Report})
	}
	aggregate.Report, _ = json.Marshal(reports)
	return aggregate, snapshots[0].BaseSHA, true
}

func (d DeliveryDependencies) mergeTargets(w http.ResponseWriter, r *http.Request, principal Principal, stored delivery.StoredChangeset) {
	c := stored.Changeset
	if err := c.ValidateMerge(); err != nil {
		writeDeliveryError(w, err)
		return
	}
	revision, _ := c.CurrentRevision()
	if len(revision.Targets) != len(c.Targets) {
		writeProblem(w, 409, "Incomplete revision", "Refresh every repository before merging")
		return
	}
	git, ok := d.Git.(*delivery.LocalGitProvider)
	if !ok {
		writeProblem(w, 503, "Coordinated Git merge unavailable", "The configured Git provider cannot perform a coordinated merge")
		return
	}
	repos := make([]string, len(c.Targets))
	for i, t := range c.Targets {
		repos[i] = t.Repository
	}
	slices.Sort(repos)
	var policies map[string]githttp.PushPolicy
	if catalog, ok := d.Catalog.(interface {
		LockGitPolicies(context.Context, string, []string) (map[string]githttp.PushPolicy, func(), error)
	}); ok {
		ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
		defer cancel()
		locked, release, err := catalog.LockGitPolicies(ctx, principal.OrganizationID, repos)
		if err != nil {
			writeProblem(w, 503, "Repository merge lock unavailable", "Could not lock all participating repositories")
			return
		}
		defer release()
		policies = locked
	} else {
		policies = make(map[string]githttp.PushPolicy, len(repos))
		for _, repo := range repos {
			policy, release, locked := d.lockBranchMergePolicy(w, r, principal.OrganizationID, repo)
			if !locked {
				return
			}
			defer release()
			policies[repo] = policy
		}
	}
	plans := make([]delivery.TargetMergePlan, len(c.Targets))
	for i, t := range c.Targets {
		policy := policies[t.Repository]
		snapshot := revision.Targets[i]
		if snapshot.Repository != t.Repository || policy.DefaultBranch == "" {
			writeProblem(w, 409, "Invalid merge target", t.Repository)
			return
		}
		if err := githttp.CheckBranchMerge(policy.RefRules, t.BaseBranch, policy.DefaultBranch, false, false); err != nil {
			writeProblem(w, 409, "Repository ruleset blocks merge", t.Repository+": "+err.Error())
			return
		}
		strategy := "merge-commit"
		if githttp.LinearHistoryRule(policy.RefRules, t.BaseBranch, policy.DefaultBranch) != "" {
			strategy = "ff-only"
		}
		if err := policy.MergeMethods.CheckBranch(strategy, policy.RefRules, t.BaseBranch, policy.DefaultBranch); err != nil {
			writeProblem(w, 409, "Merge method disabled", t.Repository+": "+err.Error())
			return
		}
		scoped, rev := *c, revision
		scoped.Repository = t.Repository
		rev.CommitSHA = snapshot.CommitSHA
		rev.BaseSHA = snapshot.BaseSHA
		if !d.checkMergeWorkflows(w, r, principal.OrganizationID, t.Repository, &scoped, rev, snapshot.BaseSHA, t.BaseBranch, policy) {
			return
		}
		plans[i] = delivery.TargetMergePlan{ChangesetTarget: t, Snapshot: snapshot, Strategy: strategy}
	}
	id, err := newID()
	if err != nil {
		writeProblem(w, 500, "Unable to record merge", "An identifier could not be generated")
		return
	}
	results, advance, err := git.PrepareTargetMerge(r.Context(), principal.OrganizationID, plans)
	if err != nil {
		writeTargetMergeError(w, err)
		return
	}
	if err = c.CompleteTargetMerge(delivery.ID(id), principal.UserID, results, time.Now().UTC()); err != nil {
		writeDeliveryError(w, err)
		return
	}
	writer, ok := d.Repository.(interface {
		UpdateWithGitAdvance(context.Context, string, *delivery.Changeset, int64, func() error) (delivery.StoredChangeset, error)
	})
	if !ok {
		writeProblem(w, 503, "Coordinated merge unavailable", "The changeset store cannot coordinate updates with Git")
		return
	}
	updated, err := writer.UpdateWithGitAdvance(r.Context(), principal.OrganizationID, c, stored.Version, advance)
	if err != nil {
		writeTargetMergeError(w, err)
		return
	}
	writeJSON(w, 200, toChangesetResponse(updated))
}

func writeTargetMergeError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, delivery.ErrVersionConflict), errors.Is(err, delivery.ErrNotFound):
		writeRepositoryError(w, err)
	case errors.Is(err, delivery.ErrWriteConflict), errors.Is(err, githttp.ErrLinearHistoryRequired):
		writeProblem(w, 409, "Git merge rejected", err.Error())
	default:
		writeProblem(w, 503, "Coordinated merge unavailable", "The target repositories or changeset store could not complete the merge")
	}
}
