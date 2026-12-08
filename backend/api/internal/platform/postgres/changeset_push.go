package postgres

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/easyhaloo/agentforge/backend/api/internal/delivery"
	"github.com/easyhaloo/agentforge/backend/api/internal/githttp"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// ProjectBranchPush applies an accepted receive to open changesets tracking the branch.
// A journal entry can be replayed after commit or observed after the branch has moved again.
func (s *Store) ProjectBranchPush(ctx context.Context, event githttp.PushEvent, update githttp.RefUpdate, git *delivery.LocalGitProvider) error {
	branch, ok := strings.CutPrefix(update.Ref, "refs/heads/")
	if !ok || branch == "" || strings.Trim(update.New, "0") == "" {
		return nil
	}
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		items, err := queryChangesets(ctx, tx, event.Organization, `organization_id=$1 AND ((repository=$2 AND source_branch=$3) OR EXISTS (
            SELECT 1 FROM delivery_changeset_targets t WHERE (t.organization_id,t.changeset_id)=(delivery_changesets.organization_id,delivery_changesets.id)
              AND t.repository=$2 AND $3 IN (t.source_branch,t.base_branch)))
			AND NOT closed AND merge_id IS NULL ORDER BY id FOR NO KEY UPDATE`, event.Repository, branch)
		if err != nil || len(items) == 0 {
			return err
		}
		// Journal filenames are unordered. An older event must never replace the live tip.
		source, err := git.ResolveRevision(ctx, event.Organization, event.Repository, update.Ref)
		if errors.Is(err, delivery.ErrRepositoryInvalid) || (err == nil && source.CommitSHA != update.New) {
			return nil
		}
		if err != nil {
			return err
		}
		revisionID := delivery.ID(uuid.NewSHA1(uuid.NameSpaceOID, []byte(event.ID+":"+update.Ref)).String())
		for _, item := range items {
			c := item.Changeset
			previous := len(c.Revisions)
			if len(c.Targets) > 0 {
				if err := c.ApplyTargetPush(revisionID, event.Repository, branch, source, event.Actor, event.CreatedAt); err != nil {
					return err
				}
			} else {
				current, _ := c.CurrentRevision()
				if current.CommitSHA == source.CommitSHA || slices.ContainsFunc(c.Revisions, func(r delivery.Revision) bool { return r.ID == revisionID }) {
					continue
				}
				var baseSHA string
				if pr := c.PullRequest; pr != nil {
					base, err := git.ResolveRevision(ctx, event.Organization, event.Repository, "refs/heads/"+pr.BaseBranch)
					if errors.Is(err, delivery.ErrRepositoryInvalid) {
						// Keep the pinned base if the branch was deleted. Merge still requires a live target.
						base.CommitSHA = current.BaseSHA
					} else if err != nil {
						return fmt.Errorf("resolve base for pull request %s: %w", c.ID, err)
					}
					baseSHA = base.CommitSHA
				}
				if err := c.ApplyPushedRevision(revisionID, branch, source, baseSHA, event.Actor, event.CreatedAt); err != nil {
					return err
				}
			}
			if len(c.Revisions) > previous {
				if _, err := updateChangeset(ctx, tx, event.Organization, c, item.Version); err != nil {
					return err
				}
			}
		}
		return nil
	})
}
