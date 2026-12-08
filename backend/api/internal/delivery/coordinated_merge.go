package delivery

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
)

// TargetMergePlan binds the authorized branch policy to the reviewed snapshot.
type TargetMergePlan struct {
	ChangesetTarget
	Snapshot RevisionTarget
	Strategy string
}

type targetUpdate struct {
	path, ref, base, commit string
	checkedOut, applied     bool
}

// PrepareTargetMerge prepares every candidate before writing any branch. Candidates are
// deterministic over pinned inputs, so retrying after a lost DB reply is safe.
func (p *LocalGitProvider) PrepareTargetMerge(ctx context.Context, org string, plans []TargetMergePlan) ([]MergeTarget, func() error, error) {
	updates := make([]targetUpdate, len(plans))
	results := make([]MergeTarget, len(plans))
	for i, plan := range plans {
		update, err := p.prepareTarget(ctx, org, plan)
		if err != nil {
			return nil, nil, fmt.Errorf("preflight %s: %w", plan.Repository, err)
		}
		updates[i] = update
		results[i] = MergeTarget{Repository: plan.Repository, TargetRef: plan.BaseBranch, MergeCommitSHA: update.commit}
	}
	return results, func() error {
		p.mu.Lock()
		defer p.mu.Unlock()
		for i, u := range updates {
			if u.applied {
				continue
			}
			if err := p.moveTarget(ctx, u, u.base, u.commit, false); err != nil {
				// Roll back only refs advanced by this call, using the candidate SHA as the lease.
				recovery, cancel := context.WithTimeout(context.WithoutCancel(ctx), 30*time.Second)
				defer cancel()
				for j := i - 1; j >= 0; j-- {
					v := updates[j]
					if !v.applied {
						if undo := p.moveTarget(recovery, v, v.commit, v.base, true); undo != nil {
							return fmt.Errorf("recover coordinated merge at %s: %w", plans[j].Repository, errors.Join(ErrProviderUnavailable, undo))
						}
					}
				}
				return fmt.Errorf("advance %s: %w", plans[i].Repository, err)
			}
		}
		return nil
	}, nil
}

func (p *LocalGitProvider) prepareTarget(ctx context.Context, org string, plan TargetMergePlan) (targetUpdate, error) {
	var u targetUpdate
	s := plan.Snapshot
	if s.Repository != plan.Repository || !validGitObjectID(s.CommitSHA) || !validGitObjectID(s.BaseSHA) {
		return u, ErrRepositoryInvalid
	}
	head, err := p.ResolveBranchSHA(ctx, org, plan.Repository, plan.SourceBranch)
	if err != nil || head != s.CommitSHA {
		return u, ErrWriteConflict
	}
	base, err := p.ResolveBranchSHA(ctx, org, plan.Repository, plan.BaseBranch)
	if err != nil {
		return u, ErrWriteConflict
	}
	path, err := p.repositoryPath(ctx, org, plan.Repository)
	if err != nil {
		return u, err
	}
	if s.BaseSHA == s.CommitSHA {
		if base != s.BaseSHA {
			return u, ErrWriteConflict
		}
		return targetUpdate{path: path, ref: "refs/heads/" + plan.BaseBranch, base: base, commit: base, applied: true}, nil
	}
	if plan.Strategy == "ff-only" {
		if err := checkLinearHistory(ctx, path, s.BaseSHA, s.CommitSHA); err != nil {
			return u, err
		}
	}
	u = targetUpdate{path: path, ref: "refs/heads/" + plan.BaseBranch, base: s.BaseSHA}
	preview, err := p.merge(ctx, org, plan.Repository, MergeRequest{Target: s.BaseSHA, Sources: []string{s.CommitSHA}, Strategy: plan.Strategy}, importCandidate)
	if err != nil {
		return u, err
	}
	if preview.Status != "clean" {
		return u, ErrWriteConflict
	}
	u.commit = preview.CandidateSHA
	if base == u.commit {
		u.applied = true
		return u, nil
	}
	if base != u.base {
		return u, ErrWriteConflict
	}
	bare, err := p.run(ctx, path, "rev-parse", "--is-bare-repository")
	if err != nil {
		return u, err
	}
	if bare == "true" {
		return u, nil
	}
	branch, _ := p.run(ctx, path, "symbolic-ref", "--quiet", "HEAD")
	u.checkedOut = branch == u.ref
	if u.checkedOut {
		status, err := p.run(ctx, path, "status", "--porcelain")
		if err != nil || status != "" {
			return u, ErrWriteConflict
		}
	} else {
		worktrees, err := p.run(ctx, path, "worktree", "list", "--porcelain")
		if err != nil || strings.Contains("\n"+worktrees+"\n", "\nbranch "+u.ref+"\n") {
			return u, ErrWriteConflict
		}
	}
	return u, nil
}

func (p *LocalGitProvider) moveTarget(ctx context.Context, u targetUpdate, from, to string, rollback bool) error {
	if !u.checkedOut {
		if _, err := p.run(ctx, u.path, "update-ref", "--no-deref", u.ref, to, from); err != nil {
			return fmt.Errorf("%w: %w", ErrWriteConflict, err)
		}
		return nil
	}
	branch, _ := p.run(ctx, u.path, "symbolic-ref", "--quiet", "HEAD")
	head, err := p.run(ctx, u.path, "rev-parse", "HEAD")
	if err != nil || branch != u.ref || head != from {
		return ErrWriteConflict
	}
	args := []string{"merge", "--ff-only", to}
	if rollback {
		args = []string{"reset", "--keep", to}
	}
	if _, err = p.run(ctx, u.path, append([]string{"-c", "core.hooksPath=/dev/null"}, args...)...); err != nil {
		return fmt.Errorf("%w: %w", ErrWriteConflict, err)
	}
	return nil
}
