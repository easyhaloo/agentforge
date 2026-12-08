package delivery

import (
	"slices"
	"strings"
	"time"
)

type ChangesetTarget struct {
	Repository   string `json:"repository"`
	BaseBranch   string `json:"base_branch"`
	SourceBranch string `json:"source_branch"`
}

type RevisionTarget struct {
	Repository string `json:"repository"`
	Ref        string `json:"ref"`
	CommitSHA  string `json:"commit_sha"`
	ParentSHA  string `json:"parent_sha,omitempty"`
	BaseSHA    string `json:"base_sha"`
}

type MergeTarget struct {
	Repository     string `json:"repository"`
	TargetRef      string `json:"target_ref"`
	MergeCommitSHA string `json:"merge_commit_sha"`
}

// orderedTargets requires exactly one result per configured repository, in configuration order.
func orderedTargets[T any](c *Changeset, input []T, repository func(T) string, valid func(ChangesetTarget, T) bool) ([]T, error) {
	if c == nil || c.PullRequest != nil || len(input) == 0 || len(input) != len(c.Targets) {
		return nil, ErrInvalidInput
	}
	byRepository := make(map[string]T, len(input))
	for _, v := range input {
		byRepository[repository(v)] = v
	}
	ordered := make([]T, 0, len(input))
	for _, target := range c.Targets {
		v, ok := byRepository[target.Repository]
		if !ok || strings.TrimSpace(target.Repository) == "" || strings.TrimSpace(target.SourceBranch) == "" || strings.TrimSpace(target.BaseBranch) == "" || !valid(target, v) {
			return nil, ErrInvalidInput
		}
		ordered = append(ordered, v)
		delete(byRepository, target.Repository)
	}
	return ordered, nil
}

func validTargetSHA(sha string) bool {
	return objectID.MatchString(sha) && strings.Trim(sha, "0") != ""
}

func (c *Changeset) AddTargetRevision(id ID, targets []RevisionTarget, actor string, now time.Time) error {
	if strings.TrimSpace(string(id)) == "" || strings.TrimSpace(actor) == "" {
		return ErrInvalidInput
	}
	ordered, err := orderedTargets(c, targets, func(t RevisionTarget) string { return t.Repository }, func(t ChangesetTarget, r RevisionTarget) bool {
		return strings.TrimPrefix(r.Ref, "refs/heads/") == t.SourceBranch && validTargetSHA(r.CommitSHA) && validTargetSHA(r.BaseSHA) && (r.ParentSHA == "" || validTargetSHA(r.ParentSHA))
	})
	if err != nil {
		return err
	}
	for i := range ordered {
		ordered[i].Ref = c.Targets[i].SourceBranch
	}
	primary := ordered[0]
	if err := c.addGitRevision(id, primary.Ref, primary.CommitSHA, primary.ParentSHA, actor, now, false); err != nil {
		return err
	}
	r := &c.Revisions[len(c.Revisions)-1]
	r.BaseSHA, r.Targets = primary.BaseSHA, ordered
	return nil
}

func (c *Changeset) CompleteTargetMerge(id ID, actor string, targets []MergeTarget, now time.Time) error {
	if strings.TrimSpace(string(id)) == "" || strings.TrimSpace(actor) == "" {
		return ErrInvalidInput
	}
	ordered, err := orderedTargets(c, targets, func(t MergeTarget) string { return t.Repository }, func(t ChangesetTarget, r MergeTarget) bool {
		return strings.TrimPrefix(r.TargetRef, "refs/heads/") == t.BaseBranch && validTargetSHA(r.MergeCommitSHA)
	})
	if err != nil {
		return err
	}
	if err := c.ValidateMerge(); err != nil {
		return err
	}
	primary := ordered[0]
	c.completeMerge(id, actor, primary.TargetRef, primary.MergeCommitSHA, ordered, now)
	return nil
}

// ApplyTargetPush refreshes just the pushed branch and retains the other pins of the reviewed snapshot.
func (c *Changeset) ApplyTargetPush(id ID, repository, branch string, source GitRevision, actor string, now time.Time) error {
	current, ok := c.CurrentRevision()
	if !ok {
		return nil
	}
	if slices.ContainsFunc(c.Revisions, func(r Revision) bool { return r.ID == id }) {
		return nil
	}
	next := slices.Clone(current.Targets)
	for i, pin := range next {
		if pin.Repository != repository {
			continue
		}
		if i >= len(c.Targets) || c.Targets[i].Repository != repository {
			return ErrRevisionNotCurrent
		}
		if branch == c.Targets[i].SourceBranch && pin.CommitSHA != source.CommitSHA {
			next[i].CommitSHA, next[i].ParentSHA = source.CommitSHA, source.ParentSHA
		}
		if branch == c.Targets[i].BaseBranch {
			next[i].BaseSHA = source.CommitSHA
		}
		if next[i] == pin {
			return nil
		}
		return c.AddTargetRevision(id, next, actor, now)
	}
	return nil
}
