package postgres

import (
	"context"
	"errors"

	"github.com/easyhaloo/agentforge/backend/api/internal/delivery"
	"github.com/jackc/pgx/v5"
)

func (s *Store) PullMergeIntent(ctx context.Context, org string, id delivery.ID) (*delivery.PullMergeIntent, error) {
	var intent delivery.PullMergeIntent
	c := &intent.Candidate
	var refs, shas []string
	err := s.pool.QueryRow(ctx, `SELECT id,revision_id,actor,created_at,target_ref,target_sha,candidate_sha,strategy,
    merge_message_title,merge_message_body,candidate_status,tree_sha,conflict_at,conflict_paths,
    ARRAY(SELECT ref FROM delivery_pull_merge_intent_sources s WHERE (s.organization_id,s.changeset_id)=(i.organization_id,i.changeset_id) ORDER BY seq),
    ARRAY(SELECT sha FROM delivery_pull_merge_intent_sources s WHERE (s.organization_id,s.changeset_id)=(i.organization_id,i.changeset_id) ORDER BY seq)
    FROM delivery_pull_merge_intents i WHERE organization_id=$1 AND changeset_id=$2`, org, id).
		Scan(&intent.ID, &intent.RevisionID, &intent.Actor, &intent.CreatedAt, &c.Target.Ref, &c.Target.SHA, &c.CandidateSHA, &intent.Strategy,
			&intent.MergeMessageTitle, &intent.MergeMessageBody, &c.Status, &c.TreeSHA, &c.ConflictAt, &c.ConflictPaths, &refs, &shas)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	for i, ref := range refs {
		c.Sources = append(c.Sources, delivery.PinnedRef{Ref: ref, SHA: shas[i]})
	}
	return &intent, nil
}

func (s *Store) WritePullMergeIntent(ctx context.Context, org string, id delivery.ID, version int64, intent *delivery.PullMergeIntent) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if err := lockChangesetVersion(ctx, tx, org, id, version); err != nil {
			if errors.Is(err, delivery.ErrNotFound) {
				return delivery.ErrVersionConflict
			}
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM delivery_pull_merge_intents WHERE organization_id=$1 AND changeset_id=$2`, org, id); err != nil || intent == nil {
			return err
		}
		var source delivery.PinnedRef
		c := intent.Candidate
		if len(c.Sources) > 0 {
			source = c.Sources[0]
		}
		if _, err := tx.Exec(ctx, `INSERT INTO delivery_pull_merge_intents (organization_id,changeset_id,id,revision_id,actor,created_at,
        target_ref,target_sha,candidate_sha,strategy,source_ref,source_sha,merge_message_title,merge_message_body,candidate_status,tree_sha,conflict_at,conflict_paths)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`, org, id, intent.ID, intent.RevisionID, intent.Actor, intent.CreatedAt,
			c.Target.Ref, c.Target.SHA, c.CandidateSHA, intent.Strategy, source.Ref, source.SHA, intent.MergeMessageTitle, intent.MergeMessageBody, c.Status, c.TreeSHA, c.ConflictAt, c.ConflictPaths); err != nil {
			return err
		}
		for i, source := range c.Sources {
			if _, err := tx.Exec(ctx, `INSERT INTO delivery_pull_merge_intent_sources (organization_id,changeset_id,seq,ref,sha) VALUES ($1,$2,$3,$4,$5)`, org, id, i+1, source.Ref, source.SHA); err != nil {
				return err
			}
		}
		return nil
	})
}

func (s *Store) CompletePullMergeIntent(ctx context.Context, org string, stored delivery.StoredChangeset, intent delivery.PullMergeIntent, git *delivery.LocalGitProvider) (delivery.StoredChangeset, error) {
	c := stored.Changeset
	revision, current := c.CurrentRevision()
	if !current || revision.ID != intent.RevisionID {
		return delivery.StoredChangeset{}, delivery.ErrVersionConflict
	}
	if err := c.CompleteMerge(intent.ID, intent.Actor, intent.Candidate.Target.Ref, intent.Candidate.CandidateSHA, intent.CreatedAt); err != nil {
		return delivery.StoredChangeset{}, err
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return delivery.StoredChangeset{}, err
	}
	defer tx.Rollback(ctx)
	if err := lockChangesetVersion(ctx, tx, org, c.ID, stored.Version); err != nil {
		return delivery.StoredChangeset{}, err
	}
	deleted, err := tx.Exec(ctx, `DELETE FROM delivery_pull_merge_intents WHERE organization_id=$1 AND changeset_id=$2 AND id=$3`, org, c.ID, intent.ID)
	if err != nil {
		return delivery.StoredChangeset{}, err
	}
	if deleted.RowsAffected() != 1 {
		return delivery.StoredChangeset{}, delivery.ErrVersionConflict
	}
	stored, err = updateChangeset(ctx, tx, org, c, stored.Version)
	if err != nil {
		return delivery.StoredChangeset{}, err
	}
	if err := closeMergedPullIssues(ctx, tx, org, c, intent.Candidate.Target.Ref, intent.Actor); err != nil {
		return delivery.StoredChangeset{}, err
	}
	if err := closeMergedCommitIssues(ctx, tx, git, org, c.Repository, intent.Candidate.Target.Ref, intent.Candidate.Target.SHA, intent.Candidate.CandidateSHA, intent.Actor); err != nil {
		return delivery.StoredChangeset{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return delivery.StoredChangeset{}, err
	}
	return stored, nil
}

// CompleteLocalMerge is the persistence path for a registered checkout merged with MergeRevision.
func (s *Store) CompleteLocalMerge(ctx context.Context, org string, stored delivery.StoredChangeset, baseSHA string, git *delivery.LocalGitProvider) (delivery.StoredChangeset, error) {
	c := stored.Changeset
	if c == nil || c.Merge == nil {
		return delivery.StoredChangeset{}, delivery.ErrInvalidInput
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return delivery.StoredChangeset{}, err
	}
	defer tx.Rollback(ctx)
	updated, err := updateChangeset(ctx, tx, org, c, stored.Version)
	if err != nil {
		return delivery.StoredChangeset{}, err
	}
	if err := closeMergedPullIssues(ctx, tx, org, c, c.Merge.TargetRef, c.Merge.Actor); err != nil {
		return delivery.StoredChangeset{}, err
	}
	if err := closeMergedCommitIssues(ctx, tx, git, org, c.Repository, c.Merge.TargetRef, baseSHA, c.Merge.CommitSHA, c.Merge.Actor); err != nil {
		return delivery.StoredChangeset{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return delivery.StoredChangeset{}, err
	}
	return updated, nil
}
