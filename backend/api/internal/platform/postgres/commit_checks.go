package postgres

import (
	"context"
	"fmt"

	"github.com/easyhaloo/agentforge/backend/api/internal/delivery"
)

const runSHA = `COALESCE(r.integration->>'candidateSHA', r.trigger_source->>'sha', r.webhook->>'sha')`
const runEventSQL = `CASE WHEN r.integration ? 'queueEntry' THEN 'merge_queue'
	WHEN r.integration IS NOT NULL THEN 'integration'
	WHEN r.webhook IS NOT NULL THEN 'webhook'
	ELSE coalesce(r.trigger_source->>'kind', 'manual') END`
const runCompletedAt = `(SELECT e.created_at FROM pipeline_run_events e
	WHERE r.status NOT IN ('queued','running') AND e.run_id=r.id AND e.step_id IS NULL AND e.kind=r.status ORDER BY e.seq DESC LIMIT 1)`

type checkTarget struct {
	repository, sha, changeset, revision string
}

func (s *Store) CommitChecks(ctx context.Context, org, repo string, shas []string) (map[string]*delivery.CommitChecksSummary, error) {
	targets := make([]checkTarget, len(shas))
	for i, sha := range shas {
		targets[i] = checkTarget{repository: repo, sha: sha}
	}
	runs, err := s.commitCheckRuns(ctx, org, targets, true)
	if err != nil {
		return nil, err
	}
	out := make(map[string]*delivery.CommitChecksSummary, len(runs))
	for i, entries := range runs {
		summary := summarizeChecks(entries)
		summary.Runs = entries
		out[shas[i]] = summary
	}
	return out, nil
}

func (s *Store) RevisionCheckRuns(ctx context.Context, org string, c *delivery.Changeset, rev delivery.Revision) ([]delivery.CommitCheckRun, error) {
	runs, err := s.commitCheckRuns(ctx, org, []checkTarget{{c.Repository, rev.CommitSHA, string(c.ID), string(rev.ID)}}, false)
	return runs[0], err
}

func (s *Store) attachPullChecks(ctx context.Context, org string, items []delivery.StoredChangeset) error {
	indices := make([]int, 0, len(items))
	targets := make([]checkTarget, 0, len(items))
	for i, item := range items {
		if rev, ok := item.Changeset.CurrentRevision(); ok && item.Changeset.PullRequest != nil {
			targets = append(targets, checkTarget{item.Changeset.Repository, rev.CommitSHA, string(item.Changeset.ID), string(rev.ID)})
			indices = append(indices, i)
		}
	}
	runs, err := s.commitCheckRuns(ctx, org, targets, true)
	for i, entries := range runs {
		items[indices[i]].Checks = summarizeChecks(entries)
	}
	return err
}

func summarizeChecks(runs []delivery.CommitCheckRun) *delivery.CommitChecksSummary {
	summary := &delivery.CommitChecksSummary{}
	for _, run := range runs {
		summary.Add(run)
	}
	return summary
}

// Commit listings take the newest run per workflow. Revision listings include all attempts,
// but exclude PR-triggered runs belonging to any other changeset or revision even on the same SHA.
func (s *Store) commitCheckRuns(ctx context.Context, org string, targets []checkTarget, latestOnly bool) (map[int][]delivery.CommitCheckRun, error) {
	out := make(map[int][]delivery.CommitCheckRun)
	if len(targets) == 0 {
		return out, nil
	}
	repos, shas, changesets, revisions := make([]string, len(targets)), make([]string, len(targets)), make([]string, len(targets)), make([]string, len(targets))
	for i, target := range targets {
		repos[i], shas[i], changesets[i], revisions[i] = target.repository, target.sha, target.changeset, target.revision
	}
	rows, err := s.pool.Query(ctx, `SELECT t.n, r.id, r.pipeline_id, coalesce(v.definition->>'name',p.name),
		r.status, `+runEventSQL+`, r.created_at, `+runCompletedAt+`
	FROM unnest($2::text[],$3::text[],$4::text[],$5::text[]) WITH ORDINALITY AS t(repo,sha,changeset,revision,n)
	CROSS JOIN LATERAL (
		SELECT DISTINCT ON (r.pipeline_id, CASE WHEN $6 THEN NULL ELSE r.id END) r.*
		FROM pipeline_runs r
		WHERE r.organization_id=$1 AND COALESCE(r.integration->>'repository',r.trigger_source->>'repository',r.repository)=t.repo
		  AND `+runSHA+`=t.sha
		  AND (t.revision='' OR r.trigger_source->>'changesetId' IS NULL OR
			(r.trigger_source->>'changesetId'=t.changeset AND r.trigger_source->>'revisionId'=t.revision))
		ORDER BY r.pipeline_id, CASE WHEN $6 THEN NULL ELSE r.id END, r.created_at DESC, r.id DESC
	) r
	JOIN pipelines p ON (p.organization_id,p.id)=(r.organization_id,r.pipeline_id)
	JOIN pipeline_versions v ON (v.organization_id,v.pipeline_id,v.number)=(r.organization_id,r.pipeline_id,r.version)
	ORDER BY t.n, r.created_at DESC, r.id DESC`, org, repos, shas, changesets, revisions, latestOnly)
	if err != nil {
		return nil, fmt.Errorf("query commit checks: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var index int
		var run delivery.CommitCheckRun
		if err := rows.Scan(&index, &run.RunID, &run.PipelineID, &run.Name, &run.Status, &run.Event, &run.CreatedAt, &run.CompletedAt); err != nil {
			return nil, fmt.Errorf("read commit check: %w", err)
		}
		out[index-1] = append(out[index-1], run)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("read commit checks: %w", err)
	}
	return out, nil
}
