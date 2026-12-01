ALTER TABLE delivery_changesets
    ADD COLUMN IF NOT EXISTS created_by TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS lifecycle_status TEXT NOT NULL DEFAULT 'draft'
        CHECK (lifecycle_status IN ('draft', 'evaluation_pending', 'evaluation_failed', 'evidence_required',
            'review_required', 'in_review', 'changes_requested', 'ready_to_merge', 'closed', 'merged')),
    ADD COLUMN IF NOT EXISTS closed BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS closed_by TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS is_pull_request BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS pr_base_branch TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS pr_source_branch TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS pr_description TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS pr_draft BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS source_branch TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS required_approvals INT NOT NULL DEFAULT 1 CHECK (required_approvals > 0),
    ADD COLUMN IF NOT EXISTS current_revision_id TEXT,
    ADD COLUMN IF NOT EXISTS merge_id TEXT,
    ADD COLUMN IF NOT EXISTS merge_revision_id TEXT,
    ADD COLUMN IF NOT EXISTS merge_actor TEXT,
    ADD COLUMN IF NOT EXISTS merge_target_ref TEXT,
    ADD COLUMN IF NOT EXISTS merge_commit_sha TEXT,
    ADD COLUMN IF NOT EXISTS merged_at TIMESTAMPTZ;

ALTER TABLE delivery_repositories
    ADD COLUMN IF NOT EXISTS required_approvals INT NOT NULL DEFAULT 1 CHECK (required_approvals > 0);

CREATE TABLE IF NOT EXISTS delivery_changeset_revisions (
    organization_id TEXT NOT NULL,
    changeset_id TEXT NOT NULL,
    id TEXT NOT NULL,
    seq INT NOT NULL CHECK (seq > 0),
    ref TEXT NOT NULL,
    commit_sha TEXT NOT NULL DEFAULT '',
    parent_sha TEXT NOT NULL DEFAULT '',
    base_sha TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (organization_id, changeset_id, id),
    UNIQUE (organization_id, changeset_id, seq),
    FOREIGN KEY (organization_id, changeset_id) REFERENCES delivery_changesets ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS delivery_changeset_evaluations (
    organization_id TEXT NOT NULL,
    changeset_id TEXT NOT NULL,
    id TEXT NOT NULL,
    revision_id TEXT NOT NULL,
    seq INT NOT NULL CHECK (seq > 0),
    base_sha TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL CHECK (status IN ('pending', 'passed', 'failed')),
    summary TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (organization_id, changeset_id, id),
    UNIQUE (organization_id, changeset_id, seq),
    FOREIGN KEY (organization_id, changeset_id) REFERENCES delivery_changesets ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS delivery_changeset_evidence (
    organization_id TEXT NOT NULL,
    changeset_id TEXT NOT NULL,
    id TEXT NOT NULL,
    revision_id TEXT NOT NULL,
    evaluation_id TEXT NOT NULL,
    seq INT NOT NULL CHECK (seq > 0),
    kind TEXT NOT NULL,
    uri TEXT NOT NULL,
    sha256 TEXT NOT NULL DEFAULT '',
    size_bytes BIGINT NOT NULL DEFAULT 0,
    status TEXT NOT NULL CHECK (status IN ('active', 'stale')),
    created_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (organization_id, changeset_id, id),
    UNIQUE (organization_id, changeset_id, seq),
    FOREIGN KEY (organization_id, changeset_id) REFERENCES delivery_changesets ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS delivery_changeset_reviews (
    organization_id TEXT NOT NULL,
    changeset_id TEXT NOT NULL,
    id TEXT NOT NULL,
    revision_id TEXT NOT NULL,
    seq INT NOT NULL CHECK (seq > 0),
    reviewer TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'stale')),
    comment TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (organization_id, changeset_id, id),
    UNIQUE (organization_id, changeset_id, seq),
    FOREIGN KEY (organization_id, changeset_id) REFERENCES delivery_changesets ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS delivery_changeset_comments (
    organization_id TEXT NOT NULL,
    changeset_id TEXT NOT NULL,
    id TEXT NOT NULL,
    seq INT NOT NULL CHECK (seq > 0),
    author TEXT NOT NULL,
    body TEXT NOT NULL,
    revision_id TEXT NOT NULL DEFAULT '',
    path TEXT NOT NULL DEFAULT '',
    side TEXT NOT NULL DEFAULT '',
    line INT NOT NULL DEFAULT 0,
    resolved_by TEXT NOT NULL DEFAULT '',
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (organization_id, changeset_id, id),
    UNIQUE (organization_id, changeset_id, seq),
    FOREIGN KEY (organization_id, changeset_id) REFERENCES delivery_changesets ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS delivery_changeset_audit (
    organization_id TEXT NOT NULL,
    changeset_id TEXT NOT NULL,
    sequence BIGINT NOT NULL CHECK (sequence > 0),
    actor TEXT NOT NULL,
    operation TEXT NOT NULL,
    target_id TEXT NOT NULL DEFAULT '',
    outcome TEXT NOT NULL,
    at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (organization_id, changeset_id, sequence),
    FOREIGN KEY (organization_id, changeset_id) REFERENCES delivery_changesets ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS delivery_pull_merge_intents (
    organization_id TEXT NOT NULL,
    changeset_id TEXT NOT NULL,
    id TEXT NOT NULL,
    revision_id TEXT NOT NULL,
    actor TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    target_ref TEXT NOT NULL,
    target_sha TEXT NOT NULL,
    candidate_sha TEXT NOT NULL DEFAULT '',
    strategy TEXT NOT NULL DEFAULT '',
    source_ref TEXT NOT NULL DEFAULT '',
    source_sha TEXT NOT NULL DEFAULT '',
    merge_message_title TEXT NOT NULL DEFAULT '',
    merge_message_body TEXT NOT NULL DEFAULT '',
    candidate_status TEXT NOT NULL DEFAULT '',
    tree_sha TEXT NOT NULL DEFAULT '',
    conflict_at INT,
    conflict_paths TEXT[],
    PRIMARY KEY (organization_id, changeset_id),
    FOREIGN KEY (organization_id, changeset_id) REFERENCES delivery_changesets ON DELETE CASCADE
);

-- Normal PR merges have one source in the intent row. Keep the full ordered
-- legacy list here, including its first entry, to preserve any multi-source intents.
CREATE TABLE IF NOT EXISTS delivery_pull_merge_intent_sources (
    organization_id TEXT NOT NULL,
    changeset_id TEXT NOT NULL,
    seq INT NOT NULL CHECK (seq > 0),
    ref TEXT NOT NULL,
    sha TEXT NOT NULL,
    PRIMARY KEY (organization_id, changeset_id, seq),
    FOREIGN KEY (organization_id, changeset_id) REFERENCES delivery_pull_merge_intents ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS delivery_changeset_revisions_commit_idx
    ON delivery_changeset_revisions (organization_id, commit_sha);
CREATE INDEX IF NOT EXISTS delivery_changeset_reviews_reviewer_idx
    ON delivery_changeset_reviews (organization_id, reviewer, status);
CREATE INDEX IF NOT EXISTS delivery_changesets_lifecycle_idx
    ON delivery_changesets (organization_id, lifecycle_status, updated_at DESC);
CREATE INDEX IF NOT EXISTS delivery_changesets_kind_idx
    ON delivery_changesets (organization_id, is_pull_request, updated_at DESC);
CREATE INDEX IF NOT EXISTS delivery_changesets_open_source_idx
    ON delivery_changesets (organization_id, repository, source_branch)
    WHERE NOT closed AND merge_id IS NULL;

DO $migration$
DECLARE
    relation_names TEXT[] := ARRAY[]::TEXT[];
    relation_name TEXT;
    mismatch BOOLEAN;
BEGIN
    LOCK TABLE delivery_changesets IN ACCESS EXCLUSIVE MODE;

    -- Backfill without replaying old pipeline or project events.
    DROP TRIGGER IF EXISTS capture_pipeline_revision ON delivery_changesets;
    DROP TRIGGER IF EXISTS capture_pipeline_revision ON delivery_changeset_revisions;
    DROP TRIGGER IF EXISTS apply_project_pull_request_closed ON delivery_changesets;
    DROP TRIGGER IF EXISTS apply_project_pull_request_merged ON delivery_changesets;
    DROP TRIGGER IF EXISTS auto_add_project_pull_request_created ON delivery_changesets;
    DROP TRIGGER IF EXISTS auto_add_project_pull_request_opened ON delivery_changesets;

    IF EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'delivery_changesets'::regclass
        AND attname = 'state' AND NOT attisdropped) THEN
        -- The duplicated identity columns must agree before the JSON copy is removed.
        IF EXISTS (SELECT 1 FROM delivery_changesets WHERE jsonb_typeof(state) <> 'object'
            OR (state->>'id') IS DISTINCT FROM id OR (state->>'repository') IS DISTINCT FROM repository
            OR (state->>'title') IS DISTINCT FROM title) THEN
            RAISE EXCEPTION 'Changeset migration: legacy identity does not match the parent row';
        END IF;
        IF EXISTS (SELECT 1 FROM delivery_changesets
            WHERE jsonb_typeof(nullif(state->'pull_request', 'null')) <> 'object'
               OR (nullif(state->'merge', 'null') IS NOT NULL AND nullif(state#>>'{merge,id}', '') IS NULL)) THEN
            RAISE EXCEPTION 'Changeset migration: invalid legacy pull request or merge';
        END IF;

        CREATE TEMP VIEW legacy_delivery_changeset_revisions AS
        SELECT c.organization_id, c.id AS changeset_id, r.value->>'id' AS id, r.seq::INT AS seq,
            r.value->>'ref' AS ref, coalesce(r.value->>'commit_sha', '') AS commit_sha,
            coalesce(r.value->>'parent_sha', '') AS parent_sha, coalesce(r.value->>'base_sha', '') AS base_sha,
            (r.value->>'created_at')::TIMESTAMPTZ AS created_at
        FROM delivery_changesets c CROSS JOIN LATERAL
            jsonb_array_elements(nullif(c.state->'revisions', 'null')) WITH ORDINALITY r(value, seq);

        CREATE TEMP VIEW legacy_delivery_changeset_evaluations AS
        SELECT c.organization_id, c.id AS changeset_id, e.value->>'id' AS id, e.value->>'revision_id' AS revision_id,
            e.seq::INT AS seq, coalesce(e.value->>'base_sha', '') AS base_sha, e.value->>'status' AS status,
            coalesce(e.value->>'summary', '') AS summary, (e.value->>'created_at')::TIMESTAMPTZ AS created_at
        FROM delivery_changesets c CROSS JOIN LATERAL
            jsonb_array_elements(nullif(c.state->'evaluations', 'null')) WITH ORDINALITY e(value, seq);

        CREATE TEMP VIEW legacy_delivery_changeset_evidence AS
        SELECT c.organization_id, c.id AS changeset_id, e.value->>'id' AS id, e.value->>'revision_id' AS revision_id,
            e.value->>'evaluation_id' AS evaluation_id, e.seq::INT AS seq, e.value->>'kind' AS kind,
            e.value->>'uri' AS uri, coalesce(e.value->>'sha256', '') AS sha256,
            coalesce((e.value->>'size_bytes')::BIGINT, (e.value->>'size')::BIGINT, 0) AS size_bytes,
            e.value->>'status' AS status, (e.value->>'created_at')::TIMESTAMPTZ AS created_at
        FROM delivery_changesets c CROSS JOIN LATERAL
            jsonb_array_elements(nullif(c.state->'evidence', 'null')) WITH ORDINALITY e(value, seq);

        CREATE TEMP VIEW legacy_delivery_changeset_reviews AS
        SELECT c.organization_id, c.id AS changeset_id, r.value->>'id' AS id, r.value->>'revision_id' AS revision_id,
            r.seq::INT AS seq, r.value->>'reviewer' AS reviewer, r.value->>'status' AS status,
            coalesce(r.value->>'comment', '') AS comment, (r.value->>'created_at')::TIMESTAMPTZ AS created_at
        FROM delivery_changesets c CROSS JOIN LATERAL
            jsonb_array_elements(nullif(c.state->'reviews', 'null')) WITH ORDINALITY r(value, seq);

        CREATE TEMP VIEW legacy_delivery_changeset_comments AS
        SELECT c.organization_id, c.id AS changeset_id, p.value->>'id' AS id, p.seq::INT AS seq,
            p.value->>'author' AS author, p.value->>'body' AS body, coalesce(p.value->>'revision_id', '') AS revision_id,
            coalesce(p.value->>'path', '') AS path, coalesce(p.value->>'side', '') AS side,
            coalesce((p.value->>'line')::INT, 0) AS line, coalesce(p.value->>'resolved_by', '') AS resolved_by,
            (p.value->>'resolved_at')::TIMESTAMPTZ AS resolved_at, (p.value->>'created_at')::TIMESTAMPTZ AS created_at
        FROM delivery_changesets c CROSS JOIN LATERAL
            jsonb_array_elements(nullif(c.state#>'{pull_request,comments}', 'null')) WITH ORDINALITY p(value, seq);

        CREATE TEMP VIEW legacy_delivery_changeset_audit AS
        SELECT c.organization_id, c.id AS changeset_id, (a.value->>'sequence')::BIGINT AS sequence,
            a.value->>'actor' AS actor, a.value->>'operation' AS operation, coalesce(a.value->>'target_id', '') AS target_id,
            a.value->>'outcome' AS outcome, (a.value->>'at')::TIMESTAMPTZ AS at
        FROM delivery_changesets c CROSS JOIN LATERAL
            jsonb_array_elements(nullif(c.state->'audit', 'null')) a(value);

        relation_names := ARRAY['delivery_changeset_revisions', 'delivery_changeset_evaluations',
            'delivery_changeset_evidence', 'delivery_changeset_reviews', 'delivery_changeset_comments', 'delivery_changeset_audit'];
    END IF;

    IF EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'delivery_changesets'::regclass
        AND attname = 'pull_merge_intent' AND NOT attisdropped) THEN
        CREATE TEMP VIEW legacy_delivery_pull_merge_intents AS
        SELECT organization_id, id AS changeset_id, intent->>'id' AS id, intent->>'revision_id' AS revision_id,
            intent->>'actor' AS actor, (intent->>'created_at')::TIMESTAMPTZ AS created_at,
            intent#>>'{candidate,target,ref}' AS target_ref, intent#>>'{candidate,target,sha}' AS target_sha,
            coalesce(intent#>>'{candidate,candidateSHA}', '') AS candidate_sha,
            coalesce(intent->>'strategy', intent#>>'{candidate,strategy}', '') AS strategy,
            coalesce(intent#>>'{candidate,sources,0,ref}', '') AS source_ref,
            coalesce(intent#>>'{candidate,sources,0,sha}', '') AS source_sha,
            coalesce(intent->>'merge_message_title', '') AS merge_message_title,
            coalesce(intent->>'merge_message_body', '') AS merge_message_body,
            coalesce(intent#>>'{candidate,status}', '') AS candidate_status,
            coalesce(intent#>>'{candidate,treeSHA}', '') AS tree_sha,
            (intent#>>'{candidate,conflictAt}')::INT AS conflict_at,
            CASE WHEN nullif(intent#>'{candidate,conflictPaths}', 'null') IS NOT NULL THEN ARRAY(
                SELECT value FROM jsonb_array_elements_text(intent#>'{candidate,conflictPaths}')
                WITH ORDINALITY p(value, seq) ORDER BY seq
            ) END AS conflict_paths
        FROM (SELECT organization_id, id, nullif(pull_merge_intent, 'null') AS intent FROM delivery_changesets) c
        WHERE intent IS NOT NULL;

        CREATE TEMP VIEW legacy_delivery_pull_merge_intent_sources AS
        SELECT c.organization_id, c.id AS changeset_id, s.seq::INT AS seq,
            s.value->>'ref' AS ref, s.value->>'sha' AS sha
        FROM delivery_changesets c CROSS JOIN LATERAL
            jsonb_array_elements(nullif(c.pull_merge_intent#>'{candidate,sources}', 'null')) WITH ORDINALITY s(value, seq);

        relation_names := relation_names || ARRAY['delivery_pull_merge_intents', 'delivery_pull_merge_intent_sources'];
    END IF;

    -- Use the same typed projections to copy and compare every row, including its ordinal.
    FOREACH relation_name IN ARRAY relation_names LOOP
        EXECUTE format('INSERT INTO %I SELECT * FROM pg_temp.%I', relation_name, 'legacy_' || relation_name);
        EXECUTE format('SELECT EXISTS (
            (TABLE pg_temp.%2$I EXCEPT ALL TABLE %1$I)
            UNION ALL (TABLE %1$I EXCEPT ALL TABLE pg_temp.%2$I)
        )', relation_name, 'legacy_' || relation_name) INTO mismatch;
        IF mismatch THEN
            RAISE EXCEPTION 'Changeset migration: backfill verification failed for %', relation_name;
        END IF;
        EXECUTE format('DROP VIEW pg_temp.%I', 'legacy_' || relation_name);
    END LOOP;

    IF 'delivery_changeset_revisions' = ANY (relation_names) THEN
        CREATE TEMP VIEW legacy_delivery_changesets AS
        SELECT c.organization_id, c.id,
            coalesce(c.state->>'created_by', '') AS created_by,
            CASE WHEN nullif(c.state->'merge', 'null') IS NOT NULL THEN 'merged'
                 WHEN flags.closed THEN 'closed'
                 WHEN rev.id IS NULL THEN 'draft'
                 WHEN evaluation.status = 'failed' THEN 'evaluation_failed'
                 WHEN evaluation.status IS DISTINCT FROM 'passed' THEN 'evaluation_pending'
                 WHEN NOT EXISTS (SELECT 1 FROM delivery_changeset_evidence e
                     WHERE (e.organization_id, e.changeset_id, e.revision_id) = (c.organization_id, c.id, rev.id)
                       AND e.status = 'active') THEN 'evidence_required'
                 WHEN review.rejected > 0 THEN 'changes_requested'
                 WHEN review.approved >= flags.required_approvals THEN 'ready_to_merge'
                 WHEN EXISTS (SELECT 1 FROM delivery_changeset_reviews r
                     WHERE (r.organization_id, r.changeset_id, r.revision_id) = (c.organization_id, c.id, rev.id)
                       AND r.status = 'pending') THEN 'in_review'
                 ELSE 'review_required' END AS lifecycle_status,
            flags.closed,
            coalesce((c.state->>'closed_at')::TIMESTAMPTZ, CASE WHEN flags.closed THEN close_event.at END) AS closed_at,
            coalesce(c.state->>'closed_by', CASE WHEN flags.closed THEN close_event.actor END, '') AS closed_by,
            nullif(c.state->'pull_request', 'null') IS NOT NULL AS is_pull_request,
            coalesce(c.state#>>'{pull_request,base_branch}', '') AS pr_base_branch,
            coalesce(c.state#>>'{pull_request,source_branch}', '') AS pr_source_branch,
            coalesce(c.state#>>'{pull_request,description}', '') AS pr_description,
            coalesce((c.state#>>'{pull_request,draft}')::BOOLEAN, false) AS pr_draft,
            regexp_replace(coalesce(nullif(c.state#>>'{pull_request,source_branch}', ''), nullif(c.state->>'source_branch', ''),
                CASE WHEN rev.ref LIKE 'refs/heads/%' THEN rev.ref
                     -- ponytail: a valid short ref can also name a tag. Only the Git repository can disambiguate it.
                     WHEN rev.ref <> '' AND rev.ref NOT LIKE 'refs/%' AND rev.ref !~ '^[[:xdigit:]]{4,64}$'
                      AND rev.ref !~ '^(HEAD|[A-Z_]+_HEAD|@)$|^[-/]|/$|//|\.$'
                      AND rev.ref !~ '[[:cntrl:][:space:]~^:?*\[\\]|\.\.|@\{|(^|/)\.|\.lock(/|$)'
                     THEN rev.ref END, ''), '^refs/heads/', '') AS source_branch,
            flags.required_approvals, rev.id AS current_revision_id,
            c.state#>>'{merge,id}' AS merge_id, c.state#>>'{merge,revision_id}' AS merge_revision_id,
            c.state#>>'{merge,actor}' AS merge_actor, c.state#>>'{merge,target_ref}' AS merge_target_ref,
            c.state#>>'{merge,commit_sha}' AS merge_commit_sha, (c.state#>>'{merge,created_at}')::TIMESTAMPTZ AS merged_at
        FROM delivery_changesets c
        CROSS JOIN LATERAL (SELECT coalesce((c.state->>'closed')::BOOLEAN, false)
            OR coalesce((c.state#>>'{pull_request,closed}')::BOOLEAN, false) AS closed,
            coalesce((c.state->>'required_approvals')::INT, 1) AS required_approvals) flags
        LEFT JOIN LATERAL (SELECT id, ref FROM delivery_changeset_revisions r
            WHERE (r.organization_id, r.changeset_id) = (c.organization_id, c.id) ORDER BY seq DESC LIMIT 1) rev ON true
        LEFT JOIN LATERAL (SELECT status FROM delivery_changeset_evaluations e
            WHERE (e.organization_id, e.changeset_id, e.revision_id) = (c.organization_id, c.id, rev.id)
            ORDER BY seq DESC LIMIT 1) evaluation ON true
        CROSS JOIN LATERAL (SELECT count(*) FILTER (WHERE status = 'approved') AS approved,
            count(*) FILTER (WHERE status = 'rejected') AS rejected
            FROM (SELECT DISTINCT ON (reviewer) status FROM delivery_changeset_reviews r
                WHERE (r.organization_id, r.changeset_id, r.revision_id) = (c.organization_id, c.id, rev.id)
                  AND r.status IN ('approved', 'rejected') ORDER BY reviewer, seq DESC) decisions) review
        LEFT JOIN LATERAL (SELECT actor, at FROM delivery_changeset_audit a
            WHERE (a.organization_id, a.changeset_id) = (c.organization_id, c.id)
              AND a.operation IN ('pull_request.closed', 'changeset.closed') AND a.outcome = 'succeeded'
            ORDER BY sequence DESC LIMIT 1) close_event ON flags.closed;

        UPDATE delivery_changesets c
        SET (created_by, lifecycle_status, closed, closed_at, closed_by, is_pull_request, pr_base_branch,
             pr_source_branch, pr_description, pr_draft, source_branch, required_approvals, current_revision_id,
             merge_id, merge_revision_id, merge_actor, merge_target_ref, merge_commit_sha, merged_at) =
            (b.created_by, b.lifecycle_status, b.closed, b.closed_at, b.closed_by, b.is_pull_request, b.pr_base_branch,
             b.pr_source_branch, b.pr_description, b.pr_draft, b.source_branch, b.required_approvals, b.current_revision_id,
             b.merge_id, b.merge_revision_id, b.merge_actor, b.merge_target_ref, b.merge_commit_sha, b.merged_at)
        FROM pg_temp.legacy_delivery_changesets b
        WHERE (c.organization_id, c.id) = (b.organization_id, b.id);

        IF EXISTS (TABLE pg_temp.legacy_delivery_changesets EXCEPT ALL
            SELECT organization_id, id, created_by, lifecycle_status, closed, closed_at, closed_by, is_pull_request,
                pr_base_branch, pr_source_branch, pr_description, pr_draft, source_branch, required_approvals,
                current_revision_id, merge_id, merge_revision_id, merge_actor, merge_target_ref, merge_commit_sha, merged_at
            FROM delivery_changesets) THEN
            RAISE EXCEPTION 'Changeset migration: backfill verification failed for delivery_changesets';
        END IF;
        DROP VIEW pg_temp.legacy_delivery_changesets;
    END IF;

    ALTER TABLE delivery_changesets DROP COLUMN IF EXISTS state, DROP COLUMN IF EXISTS pull_merge_intent;

    CREATE OR REPLACE FUNCTION capture_pipeline_revision() RETURNS trigger LANGUAGE plpgsql AS $function$
    BEGIN
        IF NEW.commit_sha !~ '^([0-9a-f]{40}|[0-9a-f]{64})$' OR NEW.commit_sha ~ '^0+$' THEN
            RETURN NEW;
        END IF;
        INSERT INTO pipeline_trigger_events(binding_id, source)
        SELECT b.id, jsonb_build_object('kind', 'changeset_revision', 'bindingId', b.id,
            'repository', c.repository, 'changesetId', c.id, 'revisionId', NEW.id,
            'sha', NEW.commit_sha, 'baseSha', NULLIF(NEW.base_sha, ''))
        FROM delivery_changesets c JOIN pipeline_trigger_bindings b
            ON (b.organization_id, b.repository) = (c.organization_id, c.repository)
        JOIN pipelines p ON (p.organization_id, p.id) = (b.organization_id, b.pipeline_id)
        JOIN delivery_repositories r ON (r.organization_id, r.slug) = (b.organization_id, b.repository)
        WHERE (c.organization_id, c.id) = (NEW.organization_id, NEW.changeset_id)
            AND b.enabled AND b.tag_pattern IS NULL AND b.branch_pattern IS NULL
            AND NOT p.disabled AND NOT r.actions_disabled
            AND p.status <> 'archived' AND c.current_revision_id = NEW.id
        ON CONFLICT DO NOTHING;
        RETURN NEW;
    END;
    $function$;

    CREATE TRIGGER capture_pipeline_revision AFTER INSERT ON delivery_changeset_revisions
    FOR EACH ROW EXECUTE FUNCTION capture_pipeline_revision();

    CREATE TRIGGER apply_project_pull_request_closed AFTER UPDATE OF closed ON delivery_changesets
    FOR EACH ROW WHEN (OLD.is_pull_request AND NOT OLD.closed AND NEW.is_pull_request AND NEW.closed AND NEW.merge_id IS NULL)
    EXECUTE FUNCTION apply_project_source_workflow('pull_request_closed');

    CREATE TRIGGER apply_project_pull_request_merged AFTER UPDATE OF merge_id ON delivery_changesets
    FOR EACH ROW WHEN (NEW.is_pull_request AND OLD.merge_id IS NULL AND NEW.merge_id IS NOT NULL)
    EXECUTE FUNCTION apply_project_source_workflow('pull_request_merged');

    CREATE TRIGGER auto_add_project_pull_request_created AFTER INSERT ON delivery_changesets
    FOR EACH ROW WHEN (NEW.is_pull_request AND NOT NEW.closed AND NEW.merge_id IS NULL)
    EXECUTE FUNCTION auto_add_project_pull_request();

    CREATE TRIGGER auto_add_project_pull_request_opened AFTER UPDATE OF is_pull_request, closed ON delivery_changesets
    FOR EACH ROW WHEN (NEW.is_pull_request AND NOT NEW.closed AND NEW.merge_id IS NULL
        AND (NOT OLD.is_pull_request OR OLD.closed))
    EXECUTE FUNCTION auto_add_project_pull_request();
END;
$migration$;
