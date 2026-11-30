package postgres

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/easyhaloo/agentforge/backend/api/internal/delivery"
	"github.com/easyhaloo/agentforge/backend/api/internal/execution"
	"github.com/easyhaloo/agentforge/backend/api/internal/pipeline"
	"github.com/jackc/pgx/v5"
)

// EnqueuePushRuns projects an accepted branch update from the Git push journal.
func (s *Store) EnqueuePushRuns(ctx context.Context, org, repository, pushID, ref, beforeSHA, sha string) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		return enqueuePushRuns(ctx, tx, org, repository, pushID, ref, beforeSHA, sha)
	})
}

func enqueuePushRuns(ctx context.Context, tx pgx.Tx, org, repository, pushID, ref, beforeSHA, sha string) error {
	branch, isBranch := strings.CutPrefix(ref, "refs/heads/")
	if !isBranch || branch == "" || strings.Trim(sha, "0") == "" || sha == beforeSHA {
		return nil
	}
	rows, err := tx.Query(ctx, `SELECT b.id,b.branch_pattern FROM pipeline_trigger_bindings b
	JOIN pipelines p ON (p.organization_id,p.id)=(b.organization_id,b.pipeline_id)
	JOIN delivery_repositories r ON (r.organization_id,r.slug)=(b.organization_id,b.repository)
	WHERE b.enabled AND NOT p.disabled AND NOT r.actions_disabled AND p.status<>'archived'
	  AND b.organization_id=$1 AND b.repository=$2 AND b.branch_pattern IS NOT NULL`, org, repository)
	if err != nil {
		return fmt.Errorf("list push trigger bindings: %w", err)
	}
	bindings, err := pgx.CollectRows(rows, pgx.RowToStructByPos[struct{ ID, Pattern string }])
	if err != nil {
		return fmt.Errorf("list push trigger bindings: %w", err)
	}
	source := execution.TriggerSource{Kind: "push", Repository: repository, Ref: ref, Branch: branch, SHA: sha, BeforeSHA: beforeSHA}
	for _, b := range bindings {
		if !pipeline.MatchBranchPattern(b.Pattern, branch) {
			continue
		}
		if _, err := tx.Exec(ctx, `INSERT INTO pipeline_trigger_events(binding_id,source)
		VALUES($1::uuid,$2::jsonb || jsonb_build_object('bindingId',$1::uuid,'pushId',$3::text))
		ON CONFLICT DO NOTHING`, b.ID, source, pushID); err != nil {
			return fmt.Errorf("enqueue push trigger events: %w", err)
		}
	}
	return nil
}

// UpdateWebFileRevision saves the revision and its push events in the same database transaction.
func (s *Store) UpdateWebFileRevision(ctx context.Context, org string, changeset *delivery.Changeset, version int64, file delivery.GitFileWrite) (delivery.StoredChangeset, error) {
	// The Git CAS already succeeded. Persist the revision and its events even if the client disconnects.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	var updated delivery.StoredChangeset
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var err error
		updated, err = updateChangeset(ctx, tx, org, changeset, version)
		if err != nil {
			return err
		}
		revision, ok := changeset.CurrentRevision()
		if !ok || revision.Ref != file.Branch || revision.CommitSHA != file.CommitSHA {
			return delivery.ErrInvalidInput
		}
		return enqueuePushRuns(ctx, tx, org, changeset.Repository, "web:"+string(revision.ID), "refs/heads/"+file.Branch, file.BeforeSHA, file.CommitSHA)
	})
	if err != nil {
		return delivery.StoredChangeset{}, err
	}
	return updated, nil
}
