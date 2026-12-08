package httpserver

import (
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/easyhaloo/agentforge/backend/api/internal/delivery"
)

type createTargetRequest struct {
	Repository      string  `json:"repository"`
	BaseBranch      *string `json:"base_branch,omitempty"`
	SourceBranch    *string `json:"source_branch,omitempty"`
	ExpectedHeadSHA *string `json:"expected_head_sha,omitempty"`
}

type revisionTargetRequest struct {
	Repository string `json:"repository"`
	Ref        string `json:"ref"`
}

type addRevisionRequest struct {
	Ref     string                  `json:"ref"`
	Targets []revisionTargetRequest `json:"targets,omitempty"`
}

func (d DeliveryDependencies) createTargetRevision(w http.ResponseWriter, r *http.Request, p Principal, c *delivery.Changeset, input []createTargetRequest) bool {
	if d.Catalog == nil || d.Git == nil {
		writeProblem(w, http.StatusServiceUnavailable, "Changeset targets unavailable", "A repository catalog and Git provider are required")
		return false
	}
	repos, err := d.Catalog.ListRepositories(r.Context(), p.OrganizationID)
	if err != nil {
		writeProblem(w, http.StatusServiceUnavailable, "Repository catalog unavailable", "Registered repositories could not be verified")
		return false
	}
	defaults := make(map[string]string, len(repos))
	for _, repo := range repos {
		defaults[repo.Slug] = repo.DefaultBranch
	}
	seen := make(map[string]bool, len(input))
	snapshots := make([]delivery.RevisionTarget, 0, len(input))
	for _, item := range input {
		repo := strings.TrimSpace(item.Repository)
		if repo == "" || seen[repo] {
			writeProblem(w, http.StatusBadRequest, "Invalid changeset target", "Each target must name a distinct repository")
			return false
		}
		defaultBranch, registered := defaults[repo]
		if !registered {
			writeProblem(w, http.StatusUnprocessableEntity, "Repository is not registered", "Every target repository must be registered in this organization")
			return false
		}
		target := delivery.ChangesetTarget{Repository: repo, BaseBranch: defaultBranch, SourceBranch: defaultBranch}
		if item.BaseBranch != nil {
			target.BaseBranch = *item.BaseBranch
		}
		if item.SourceBranch != nil {
			target.SourceBranch = *item.SourceBranch
		}
		if !validPullBranch(target.BaseBranch) || !validPullBranch(target.SourceBranch) {
			writeProblem(w, http.StatusBadRequest, "Invalid target branch", "Base and source branches must be valid branch names")
			return false
		}
		seen[target.Repository] = true
		snapshot, ok := d.resolveChangesetTarget(w, r, p, target)
		if !ok {
			return false
		}
		if item.ExpectedHeadSHA != nil && *item.ExpectedHeadSHA != snapshot.CommitSHA {
			writeProblem(w, http.StatusConflict, "Source branch moved", "Compare the current source branch in "+target.Repository+" before creating the changeset")
			return false
		}
		c.Targets = append(c.Targets, target)
		snapshots = append(snapshots, snapshot)
	}
	return appendTargetRevision(w, p, c, snapshots)
}

func (d DeliveryDependencies) resolveChangesetTarget(w http.ResponseWriter, r *http.Request, p Principal, target delivery.ChangesetTarget) (delivery.RevisionTarget, bool) {
	base, err := d.Git.ResolveRevision(r.Context(), p.OrganizationID, target.Repository, "refs/heads/"+target.BaseBranch)
	if err != nil || base.CommitSHA == "" {
		writeProblem(w, http.StatusUnprocessableEntity, "Base branch unavailable", "Could not resolve the base branch in "+target.Repository)
		return delivery.RevisionTarget{}, false
	}
	head := base
	if target.SourceBranch != target.BaseBranch {
		head, err = d.Git.ResolveRevision(r.Context(), p.OrganizationID, target.Repository, "refs/heads/"+target.SourceBranch)
		if err != nil || head.CommitSHA == "" {
			writeProblem(w, http.StatusUnprocessableEntity, "Source branch unavailable", "Could not resolve the source branch in "+target.Repository)
			return delivery.RevisionTarget{}, false
		}
	}
	return delivery.RevisionTarget{Repository: target.Repository, Ref: target.SourceBranch, CommitSHA: head.CommitSHA, ParentSHA: head.ParentSHA, BaseSHA: base.CommitSHA}, true
}

func appendTargetRevision(w http.ResponseWriter, p Principal, c *delivery.Changeset, snapshots []delivery.RevisionTarget) bool {
	id, err := newID()
	if err != nil {
		writeProblem(w, http.StatusInternalServerError, "Unable to create revision", "An identifier could not be generated")
		return false
	}
	if err := c.AddTargetRevision(delivery.ID(id), snapshots, p.UserID, time.Now().UTC()); err != nil {
		writeDeliveryError(w, err)
		return false
	}
	return true
}

// Match snapshots by repository so storage order cannot associate a SHA with another repository.
func pinnedChangesetTargets(w http.ResponseWriter, c *delivery.Changeset) ([]delivery.RevisionTarget, bool) {
	revision, ok := c.CurrentRevision()
	if ok && len(revision.Targets) == len(c.Targets) {
		byRepo := make(map[string]delivery.RevisionTarget, len(revision.Targets))
		for _, pin := range revision.Targets {
			byRepo[pin.Repository] = pin
		}
		pins := make([]delivery.RevisionTarget, 0, len(c.Targets))
		for _, target := range c.Targets {
			pin, found := byRepo[target.Repository]
			pin.Ref = strings.TrimPrefix(pin.Ref, "refs/heads/")
			if !found || pin.CommitSHA == "" || pin.BaseSHA == "" || pin.Ref != target.SourceBranch {
				break
			}
			delete(byRepo, target.Repository)
			pins = append(pins, pin)
		}
		if len(pins) == len(c.Targets) {
			return pins, true
		}
	}
	writeProblem(w, http.StatusConflict, "Incomplete revision", "A pinned comparison is required for every changeset target")
	return nil, false
}

func (d DeliveryDependencies) refreshTargetRevision(w http.ResponseWriter, r *http.Request, p Principal, c *delivery.Changeset, input addRevisionRequest) bool {
	if input.Ref != "" && len(c.Targets) == 1 && input.Targets == nil {
		input.Targets = []revisionTargetRequest{{Repository: c.Targets[0].Repository, Ref: input.Ref}}
	} else if input.Ref != "" || len(input.Targets) == 0 {
		writeProblem(w, http.StatusBadRequest, "Invalid revision targets", "Specify the repository and source ref for each target to refresh")
		return false
	}
	pins, ok := pinnedChangesetTargets(w, c)
	if !ok {
		return false
	}
	positions := make(map[string]int, len(c.Targets))
	for i, target := range c.Targets {
		positions[target.Repository] = i
	}
	for _, item := range input.Targets {
		i, found := positions[item.Repository]
		if !found || strings.TrimPrefix(item.Ref, "refs/heads/") != c.Targets[i].SourceBranch {
			writeProblem(w, http.StatusBadRequest, "Invalid revision target", "Each target must identify a distinct participating repository and its configured source branch")
			return false
		}
		delete(positions, item.Repository)
		pins[i], ok = d.resolveChangesetTarget(w, r, p, c.Targets[i])
		if !ok {
			return false
		}
	}
	return appendTargetRevision(w, p, c, pins)
}

func (d DeliveryDependencies) compareChangesetTargets(w http.ResponseWriter, r *http.Request, p Principal, c *delivery.Changeset) {
	pins, ok := pinnedChangesetTargets(w, c)
	if !ok {
		return
	}
	if d.Preview == nil {
		writeProblem(w, http.StatusServiceUnavailable, "Repository preview unavailable", "A Git preview reader is required")
		return
	}
	type targetComparison struct {
		repositoryComparison
		BaseBranch   string `json:"base_branch"`
		SourceBranch string `json:"source_branch"`
	}
	comparisons := make([]targetComparison, 0, len(pins))
	for i, pin := range pins {
		diff, err := d.compareCommits(r.Context(), p.OrganizationID, pin.Repository, pin.BaseSHA, pin.CommitSHA, "merge-base", true)
		if errors.Is(err, errCommitChecks) {
			writeChecksUnavailable(w)
			return
		}
		if errors.Is(err, delivery.ErrPreviewTooLarge) {
			writeProblem(w, http.StatusRequestEntityTooLarge, "Comparison too large", "The comparison exceeds the preview limit for "+pin.Repository)
			return
		}
		if err != nil {
			writeProblem(w, http.StatusUnprocessableEntity, "Comparison failed", "Could not compute the diff for "+pin.Repository)
			return
		}
		comparisons = append(comparisons, targetComparison{diff, c.Targets[i].BaseBranch, c.Targets[i].SourceBranch})
	}
	writeJSON(w, http.StatusOK, map[string]any{"targets": comparisons})
}
