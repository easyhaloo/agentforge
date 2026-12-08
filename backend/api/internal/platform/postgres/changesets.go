package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/easyhaloo/agentforge/backend/api/internal/delivery"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

const changesetFields = `repository,title,created_by,lifecycle_status,closed,closed_at,closed_by,
	is_pull_request,pr_base_branch,pr_source_branch,pr_description,pr_draft,source_branch,required_approvals,
	current_revision_id,merge_id,merge_revision_id,merge_actor,merge_target_ref,merge_commit_sha,merged_at,description,draft`

func changesetValues(org string, c *delivery.Changeset) []any {
	pr := c.PullRequest
	if pr == nil {
		pr = &delivery.PullRequest{}
	}
	sourceBranch := c.SourceBranch
	if c.PullRequest != nil {
		sourceBranch = pr.SourceBranch
	}
	revision, _ := c.CurrentRevision()
	var mergeID, mergeRevision, mergeActor, mergeTarget, mergeSHA, mergedAt any
	if m := c.Merge; m != nil {
		mergeID, mergeRevision, mergeActor, mergeTarget, mergeSHA, mergedAt = m.ID, m.RevisionID, m.Actor, m.TargetRef, m.CommitSHA, m.CreatedAt
	}
	return []any{org, c.ID, c.Repository, c.Title, c.CreatedBy, c.Lifecycle(), c.IsClosed(), c.ClosedAt, c.ClosedBy,
		c.PullRequest != nil, pr.BaseBranch, pr.SourceBranch, pr.Description, pr.Draft, sourceBranch, max(1, c.RequiredApprovals),
		revision.ID, mergeID, mergeRevision, mergeActor, mergeTarget, mergeSHA, mergedAt, c.Description, c.Draft}
}

func (s *Store) Create(ctx context.Context, org string, c *delivery.Changeset) (stored delivery.StoredChangeset, err error) {
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		stored, err = createChangeset(ctx, tx, org, c)
		return err
	})
	return stored, err
}

func createChangeset(ctx context.Context, tx pgx.Tx, org string, c *delivery.Changeset) (delivery.StoredChangeset, error) {
	if strings.TrimSpace(org) == "" || c == nil || c.ID == "" {
		return delivery.StoredChangeset{}, delivery.ErrInvalidInput
	}
	if c.RequiredApprovals == 0 {
		repositories := []string{c.Repository}
		for _, target := range c.Targets {
			repositories = append(repositories, target.Repository)
		}
		if err := tx.QueryRow(ctx, `SELECT COALESCE(MAX(required_approvals),1) FROM delivery_repositories
    WHERE organization_id=$1 AND slug=ANY($2)`, org, repositories).Scan(&c.RequiredApprovals); err != nil {
			return delivery.StoredChangeset{}, err
		}
		if c.RequiredApprovals == 1 {
			c.RequiredApprovals = 0
		}
	}
	stored := delivery.StoredChangeset{Changeset: c}
	// Pull requests keep a stable display number; changesets leave it NULL. The sequence is
	// created by the commit-checks/pull-number migration and the column survives normalization.
	values := append(changesetValues(org, c), c.PullRequest != nil)
	err := tx.QueryRow(ctx, `INSERT INTO delivery_changesets (organization_id,id,`+changesetFields+`,pull_number)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,NULLIF($17,''),$18,$19,$20,$21,$22,$23,$24,$25,
			CASE WHEN $26 THEN nextval('delivery_pull_number_seq') END)
		RETURNING version,created_at,updated_at,pull_number`, values...).Scan(&stored.Version, &stored.CreatedAt, &stored.UpdatedAt, &stored.PullNumber)
	if err != nil {
		var pgError *pgconn.PgError
		if errors.As(err, &pgError) && pgError.Code == "23505" {
			return delivery.StoredChangeset{}, ErrVersionConflict
		}
		return delivery.StoredChangeset{}, fmt.Errorf("create changeset: %w", err)
	}
	return stored, writeChangesetHistory(ctx, tx, org, c)
}

func (s *Store) Update(ctx context.Context, org string, c *delivery.Changeset, version int64) (stored delivery.StoredChangeset, err error) {
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		stored, err = updateChangeset(ctx, tx, org, c, version)
		return err
	})
	return stored, err
}

// UpdateWithGitAdvance claims the optimistic Changeset version before modifying Git.
func (s *Store) UpdateWithGitAdvance(ctx context.Context, org string, c *delivery.Changeset, version int64, advance func() error) (delivery.StoredChangeset, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return delivery.StoredChangeset{}, err
	}
	defer tx.Rollback(ctx)
	updated, err := updateChangeset(ctx, tx, org, c, version)
	if err != nil {
		return delivery.StoredChangeset{}, err
	}
	if err := advance(); err != nil {
		return delivery.StoredChangeset{}, err
	}
	commitCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	return updated, tx.Commit(commitCtx)
}

// Intent writes and aggregate writes take the same parent row lock before checking the intent.
func lockChangesetVersion(ctx context.Context, tx pgx.Tx, org string, id delivery.ID, expected int64) error {
	var version int64
	err := tx.QueryRow(ctx, `SELECT version FROM delivery_changesets WHERE organization_id=$1 AND id=$2 FOR NO KEY UPDATE`, org, id).Scan(&version)
	if errors.Is(err, pgx.ErrNoRows) {
		return delivery.ErrNotFound
	}
	if err == nil && version != expected {
		return ErrVersionConflict
	}
	return err
}

func updateChangeset(ctx context.Context, tx pgx.Tx, org string, c *delivery.Changeset, version int64) (delivery.StoredChangeset, error) {
	if strings.TrimSpace(org) == "" || c == nil || c.ID == "" || version < 1 {
		return delivery.StoredChangeset{}, delivery.ErrInvalidInput
	}
	if err := lockChangesetVersion(ctx, tx, org, c.ID, version); err != nil {
		return delivery.StoredChangeset{}, err
	}
	stored := delivery.StoredChangeset{Changeset: c}
	err := tx.QueryRow(ctx, `UPDATE delivery_changesets SET (`+changesetFields+`)=
		($3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,NULLIF($17,''),$18,$19,$20,$21,$22,$23,$24,$25),
		version=version+1,updated_at=now() WHERE organization_id=$1 AND id=$2
		AND NOT EXISTS (SELECT 1 FROM delivery_pull_merge_intents WHERE organization_id=$1 AND changeset_id=$2)
		RETURNING version,created_at,updated_at,pull_number`, changesetValues(org, c)...).Scan(&stored.Version, &stored.CreatedAt, &stored.UpdatedAt, &stored.PullNumber)
	if errors.Is(err, pgx.ErrNoRows) {
		return delivery.StoredChangeset{}, ErrVersionConflict
	}
	if err != nil {
		return delivery.StoredChangeset{}, fmt.Errorf("update changeset: %w", err)
	}
	return stored, writeChangesetHistory(ctx, tx, org, c)
}

func writeChangesetHistory(ctx context.Context, tx pgx.Tx, org string, c *delivery.Changeset) error {
	var batch pgx.Batch
	repos := make([]string, len(c.Targets))
	for i, t := range c.Targets {
		repos[i] = t.Repository
		batch.Queue(`INSERT INTO delivery_changeset_targets AS old (organization_id,changeset_id,position,repository,base_branch,source_branch)
    VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (organization_id,changeset_id,repository) DO UPDATE
    SET position=EXCLUDED.position,base_branch=EXCLUDED.base_branch,source_branch=EXCLUDED.source_branch
    WHERE (old.position,old.base_branch,old.source_branch) IS DISTINCT FROM (EXCLUDED.position,EXCLUDED.base_branch,EXCLUDED.source_branch)`, org, c.ID, i, t.Repository, t.BaseBranch, t.SourceBranch)
	}
	batch.Queue(`DELETE FROM delivery_changeset_targets WHERE organization_id=$1 AND changeset_id=$2 AND repository <> ALL($3::text[])`, org, c.ID, repos)
	if c.Merge != nil {
		for i, t := range c.Merge.Targets {
			batch.Queue(`INSERT INTO delivery_changeset_merge_targets (organization_id,changeset_id,position,repository,target_ref,merge_commit_sha)
     VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (organization_id,changeset_id,repository) DO NOTHING`, org, c.ID, i, t.Repository, t.TargetRef, t.MergeCommitSHA)
		}
	}
	for i, r := range c.Revisions {
		batch.Queue(`INSERT INTO delivery_changeset_revisions (organization_id,changeset_id,seq,id,ref,commit_sha,parent_sha,base_sha,created_at)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (organization_id,changeset_id,id) DO NOTHING`, org, c.ID, i+1, r.ID, r.Ref, r.CommitSHA, r.ParentSHA, r.BaseSHA, r.CreatedAt)
		for j, t := range r.Targets {
			batch.Queue(`INSERT INTO delivery_changeset_revision_targets (organization_id,changeset_id,revision_id,position,repository,ref,commit_sha,parent_sha,base_sha)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (organization_id,changeset_id,revision_id,repository) DO NOTHING`, org, c.ID, r.ID, j, t.Repository, t.Ref, t.CommitSHA, t.ParentSHA, t.BaseSHA)
		}
	}
	for i, e := range c.Evaluations {
		batch.Queue(`INSERT INTO delivery_changeset_evaluations (organization_id,changeset_id,seq,id,revision_id,base_sha,status,summary,created_at)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (organization_id,changeset_id,id) DO NOTHING`, org, c.ID, i+1, e.ID, e.RevisionID, e.BaseSHA, e.Status, e.Summary, e.CreatedAt)
	}
	for i, e := range c.Evidence {
		batch.Queue(`INSERT INTO delivery_changeset_evidence AS old (organization_id,changeset_id,seq,id,revision_id,evaluation_id,kind,uri,sha256,size_bytes,status,created_at)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT (organization_id,changeset_id,id) DO UPDATE SET status=EXCLUDED.status
			WHERE old.status IS DISTINCT FROM EXCLUDED.status`, org, c.ID, i+1, e.ID, e.RevisionID, e.EvaluationID, e.Kind, e.URI, e.SHA256, e.Size, e.Status, e.CreatedAt)
	}
	for i, r := range c.Reviews {
		batch.Queue(`INSERT INTO delivery_changeset_reviews AS old (organization_id,changeset_id,seq,id,revision_id,reviewer,status,comment,created_at)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (organization_id,changeset_id,id) DO UPDATE SET status=EXCLUDED.status,comment=EXCLUDED.comment
			WHERE (old.status,old.comment) IS DISTINCT FROM (EXCLUDED.status,EXCLUDED.comment)`, org, c.ID, i+1, r.ID, r.RevisionID, r.Reviewer, r.Status, r.Comment, r.CreatedAt)
	}
	if c.PullRequest != nil {
		for i, m := range c.PullRequest.Comments {
			batch.Queue(`INSERT INTO delivery_changeset_comments AS old (organization_id,changeset_id,seq,id,author,body,created_at,revision_id,path,side,line,resolved_by,resolved_at)
				VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT (organization_id,changeset_id,id) DO UPDATE
				SET resolved_by=EXCLUDED.resolved_by,resolved_at=EXCLUDED.resolved_at
				WHERE (old.resolved_by,old.resolved_at) IS DISTINCT FROM (EXCLUDED.resolved_by,EXCLUDED.resolved_at)`, org, c.ID, i+1, m.ID, m.Author, m.Body, m.CreatedAt, m.RevisionID, m.Path, m.Side, m.Line, m.ResolvedBy, m.ResolvedAt)
		}
	}
	for _, a := range c.Audit {
		batch.Queue(`INSERT INTO delivery_changeset_audit (organization_id,changeset_id,sequence,actor,operation,target_id,outcome,at)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING`, org, c.ID, a.Sequence, a.Actor, a.Operation, a.TargetID, a.Outcome, a.At)
	}
	if batch.Len() == 0 {
		return nil
	}
	if err := tx.SendBatch(ctx, &batch).Close(); err != nil {
		return fmt.Errorf("write changeset relations: %w", err)
	}
	return nil
}

func (s *Store) Get(ctx context.Context, org string, id delivery.ID) (delivery.StoredChangeset, error) {
	if strings.TrimSpace(org) == "" || id == "" {
		return delivery.StoredChangeset{}, delivery.ErrInvalidInput
	}
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return delivery.StoredChangeset{}, err
	}
	defer tx.Rollback(ctx)
	return getChangeset(ctx, tx, org, id)
}

func getChangeset(ctx context.Context, tx pgx.Tx, org string, id delivery.ID) (delivery.StoredChangeset, error) {
	items, err := queryChangesets(ctx, tx, org, `organization_id=$1 AND id=$2`, id)
	if err != nil {
		return delivery.StoredChangeset{}, err
	}
	if len(items) == 0 {
		return delivery.StoredChangeset{}, delivery.ErrNotFound
	}
	return items[0], nil
}

func (s *Store) List(ctx context.Context, org string, filter delivery.ListFilter, limit, offset int) ([]delivery.StoredChangeset, delivery.ListCounts, error) {
	if strings.TrimSpace(org) == "" || limit < 1 || limit > 100 || offset < 0 {
		return nil, delivery.ListCounts{}, delivery.ErrInvalidInput
	}
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return nil, delivery.ListCounts{}, err
	}
	defer tx.Rollback(ctx)
	where := "organization_id=$1"
	args := []any{}
	add := func(condition string, arg any) {
		args = append(args, arg)
		where += " AND " + strings.ReplaceAll(condition, "?", fmt.Sprintf("$%d", len(args)+1))
	}
	if filter.Repository != "" {
		add(`(repository=? OR EXISTS (SELECT 1 FROM delivery_changeset_targets t
     WHERE (t.organization_id,t.changeset_id)=(delivery_changesets.organization_id,delivery_changesets.id) AND t.repository=?))`, filter.Repository)
	}
	if filter.Status != "" {
		add("lifecycle_status=?", filter.Status)
	}
	if filter.Reviewer != "" {
		add(`EXISTS (SELECT 1 FROM delivery_changeset_reviews r
			WHERE (r.organization_id,r.changeset_id,r.revision_id)=(delivery_changesets.organization_id,delivery_changesets.id,current_revision_id)
			AND r.reviewer=? AND r.status<>'stale')`, filter.Reviewer)
	}
	if filter.Author != "" {
		add("created_by=?", filter.Author)
	}
	if filter.Kind == "pr" {
		where += " AND is_pull_request"
	} else if filter.Kind == "changeset" {
		where += " AND NOT is_pull_request"
	}
	if q := strings.TrimSpace(filter.Query); q != "" {
		add(`(strpos(lower(id),lower(?))>0 OR strpos(lower(title),lower(?))>0
			OR strpos(lower(repository),lower(?))>0 OR strpos(lower(created_by),lower(?))>0
    OR EXISTS (SELECT 1 FROM delivery_changeset_targets t WHERE (t.organization_id,t.changeset_id)=(delivery_changesets.organization_id,delivery_changesets.id)
      AND strpos(lower(t.repository),lower(?))>0))`, q)
	}
	const openPredicate = "NOT closed AND merge_id IS NULL"
	const closedPredicate = "closed OR merge_id IS NOT NULL"
	listWhere := where
	switch filter.State {
	case "open":
		listWhere += " AND (" + openPredicate + ")"
	case "closed":
		listWhere += " AND (" + closedPredicate + ")"
	}
	var counts delivery.ListCounts
	countArgs := append([]any{org}, args...)
	if filter.Repository != "" {
		err = tx.QueryRow(ctx, "SELECT count(*) FILTER (WHERE "+openPredicate+"), count(*) FILTER (WHERE "+closedPredicate+") FROM delivery_changesets WHERE "+where, countArgs...).Scan(&counts.Open, &counts.Closed)
		switch filter.State {
		case "open":
			counts.Total = counts.Open
		case "closed":
			counts.Total = counts.Closed
		default:
			counts.Total = counts.Open + counts.Closed
		}
	} else {
		err = tx.QueryRow(ctx, "SELECT count(*) FROM delivery_changesets WHERE "+listWhere, countArgs...).Scan(&counts.Total)
	}
	if err != nil {
		return nil, delivery.ListCounts{}, fmt.Errorf("count changesets: %w", err)
	}
	order := "updated_at DESC"
	switch filter.Sort {
	case delivery.ListCreatedDesc:
		order = "created_at DESC"
	case delivery.ListCreatedAsc:
		order = "created_at ASC"
	}
	listWhere += fmt.Sprintf(` ORDER BY %s,id COLLATE "C" LIMIT $%d OFFSET $%d`, order, len(args)+2, len(args)+3)
	items, err := queryChangesets(ctx, tx, org, listWhere, append(args, limit, offset)...)
	if err != nil {
		return nil, delivery.ListCounts{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, delivery.ListCounts{}, err
	}
	return items, counts, s.attachPullChecks(ctx, org, items)
}

// queryChangesets loads typed history for the selected IDs only, using one batch for the whole page.
func queryChangesets(ctx context.Context, tx pgx.Tx, org, where string, args ...any) ([]delivery.StoredChangeset, error) {
	rows, err := tx.Query(ctx, `SELECT id,repository,title,created_by,closed,closed_at,closed_by,source_branch,required_approvals,
		is_pull_request,pr_base_branch,pr_source_branch,pr_description,pr_draft,merge_id,merge_revision_id,merge_actor,merge_target_ref,merge_commit_sha,merged_at,description,draft,
		version,created_at,updated_at,pull_number FROM delivery_changesets WHERE `+where, append([]any{org}, args...)...)
	if err != nil {
		return nil, err
	}
	items, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (delivery.StoredChangeset, error) {
		var c delivery.Changeset
		var pr delivery.PullRequest
		var isPR bool
		var mid, revision, actor, target, sha *string
		var mergedAt *time.Time
		stored := delivery.StoredChangeset{Changeset: &c}
		err := row.Scan(&c.ID, &c.Repository, &c.Title, &c.CreatedBy, &c.Closed, &c.ClosedAt, &c.ClosedBy, &c.SourceBranch, &c.RequiredApprovals,
			&isPR, &pr.BaseBranch, &pr.SourceBranch, &pr.Description, &pr.Draft, &mid, &revision, &actor, &target, &sha, &mergedAt, &c.Description, &c.Draft,
			&stored.Version, &stored.CreatedAt, &stored.UpdatedAt, &stored.PullNumber)
		if err != nil {
			return stored, err
		}
		if c.RequiredApprovals == 1 {
			c.RequiredApprovals = 0 // zero denotes the default in the domain
		}
		if isPR {
			pr.Closed = c.Closed
			c.PullRequest, c.SourceBranch = &pr, ""
		}
		if mid != nil {
			c.Merge = &delivery.Merge{ID: delivery.ID(*mid), RevisionID: delivery.ID(*revision), Actor: *actor, TargetRef: *target, CommitSHA: *sha, CreatedAt: *mergedAt}
		}
		return stored, nil
	})
	if err != nil || len(items) == 0 {
		return items, err
	}
	return items, readChangesetHistory(ctx, tx, org, items)
}

func readChangesetHistory(ctx context.Context, tx pgx.Tx, org string, items []delivery.StoredChangeset) error {
	byID := make(map[delivery.ID]*delivery.Changeset, len(items))
	ids := make([]delivery.ID, 0, len(items))
	for _, item := range items {
		byID[item.Changeset.ID] = item.Changeset
		ids = append(ids, item.Changeset.ID)
	}
	var batch pgx.Batch
	queue := func(table, fields, sequence string, scan func(*delivery.Changeset, pgx.CollectableRow) error) {
		batch.Queue(`SELECT changeset_id,`+fields+` FROM delivery_changeset_`+table+
			` WHERE organization_id=$1 AND changeset_id=ANY($2) ORDER BY changeset_id,`+sequence, org, ids).Query(func(rows pgx.Rows) error {
			var id delivery.ID
			key := make([]any, len(rows.FieldDescriptions()))
			key[0] = &id
			for rows.Next() {
				if err := rows.Scan(key...); err != nil {
					return err
				}
				if err := scan(byID[id], rows); err != nil {
					return err
				}
			}
			return rows.Err()
		})
	}
	queue("targets", "repository,base_branch,source_branch", "position", func(c *delivery.Changeset, row pgx.CollectableRow) error {
		var t delivery.ChangesetTarget
		err := row.Scan(nil, &t.Repository, &t.BaseBranch, &t.SourceBranch)
		c.Targets = append(c.Targets, t)
		return err
	})
	type revisionKey struct{ changeset, revision delivery.ID }
	positions := make(map[revisionKey]int)
	queue("revisions", "id,ref,commit_sha,parent_sha,base_sha,created_at", "seq", func(c *delivery.Changeset, row pgx.CollectableRow) error {
		var r delivery.Revision
		err := row.Scan(nil, &r.ID, &r.Ref, &r.CommitSHA, &r.ParentSHA, &r.BaseSHA, &r.CreatedAt)
		positions[revisionKey{c.ID, r.ID}] = len(c.Revisions)
		c.Revisions = append(c.Revisions, r)
		return err
	})
	queue("revision_targets", "revision_id,repository,ref,commit_sha,parent_sha,base_sha", "revision_id,position", func(c *delivery.Changeset, row pgx.CollectableRow) error {
		var revision delivery.ID
		var t delivery.RevisionTarget
		if err := row.Scan(nil, &revision, &t.Repository, &t.Ref, &t.CommitSHA, &t.ParentSHA, &t.BaseSHA); err != nil {
			return err
		}
		r := &c.Revisions[positions[revisionKey{c.ID, revision}]]
		r.Targets = append(r.Targets, t)
		return nil
	})
	queue("merge_targets", "repository,target_ref,merge_commit_sha", "position", func(c *delivery.Changeset, row pgx.CollectableRow) error {
		var t delivery.MergeTarget
		if c.Merge == nil {
			return fmt.Errorf("orphaned merge result for changeset %s", c.ID)
		}
		err := row.Scan(nil, &t.Repository, &t.TargetRef, &t.MergeCommitSHA)
		c.Merge.Targets = append(c.Merge.Targets, t)
		return err
	})
	queue("evaluations", "id,revision_id,base_sha,status,summary,created_at", "seq", func(c *delivery.Changeset, row pgx.CollectableRow) error {
		var e delivery.Evaluation
		err := row.Scan(nil, &e.ID, &e.RevisionID, &e.BaseSHA, &e.Status, &e.Summary, &e.CreatedAt)
		c.Evaluations = append(c.Evaluations, e)
		return err
	})
	queue("evidence", "id,revision_id,evaluation_id,kind,uri,sha256,size_bytes,status,created_at", "seq", func(c *delivery.Changeset, row pgx.CollectableRow) error {
		var e delivery.Evidence
		err := row.Scan(nil, &e.ID, &e.RevisionID, &e.EvaluationID, &e.Kind, &e.URI, &e.SHA256, &e.Size, &e.Status, &e.CreatedAt)
		c.Evidence = append(c.Evidence, e)
		return err
	})
	queue("reviews", "id,revision_id,reviewer,status,comment,created_at", "seq", func(c *delivery.Changeset, row pgx.CollectableRow) error {
		var r delivery.Review
		err := row.Scan(nil, &r.ID, &r.RevisionID, &r.Reviewer, &r.Status, &r.Comment, &r.CreatedAt)
		c.Reviews = append(c.Reviews, r)
		return err
	})
	queue("comments", "id,author,body,created_at,revision_id,path,side,line,resolved_by,resolved_at", "seq", func(c *delivery.Changeset, row pgx.CollectableRow) error {
		var m delivery.PRComment
		err := row.Scan(nil, &m.ID, &m.Author, &m.Body, &m.CreatedAt, &m.RevisionID, &m.Path, &m.Side, &m.Line, &m.ResolvedBy, &m.ResolvedAt)
		if err == nil && c.PullRequest != nil {
			c.PullRequest.Comments = append(c.PullRequest.Comments, m)
		}
		return err
	})
	queue("audit", "sequence,actor,operation,target_id,outcome,at", "sequence", func(c *delivery.Changeset, row pgx.CollectableRow) error {
		var a delivery.AuditEvent
		err := row.Scan(nil, &a.Sequence, &a.Actor, &a.Operation, &a.TargetID, &a.Outcome, &a.At)
		c.Audit = append(c.Audit, a)
		return err
	})
	if err := tx.SendBatch(ctx, &batch).Close(); err != nil {
		return fmt.Errorf("read changeset relations: %w", err)
	}
	return nil
}
