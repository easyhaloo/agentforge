ALTER TABLE delivery_changesets
    ADD COLUMN description TEXT NOT NULL DEFAULT '',
    ADD COLUMN draft BOOLEAN NOT NULL DEFAULT false;

UPDATE delivery_changesets SET description = pr_description, draft = pr_draft WHERE is_pull_request;

CREATE TABLE delivery_changeset_targets (
    organization_id TEXT NOT NULL,
    changeset_id TEXT NOT NULL,
    position INT NOT NULL CHECK (position >= 0),
    repository TEXT NOT NULL,
    base_branch TEXT NOT NULL,
    source_branch TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, changeset_id, repository),
    UNIQUE (organization_id, changeset_id, position) DEFERRABLE INITIALLY DEFERRED,
    FOREIGN KEY (organization_id, changeset_id) REFERENCES delivery_changesets ON DELETE CASCADE
);
CREATE INDEX delivery_changeset_targets_by_repository ON delivery_changeset_targets (organization_id, repository, changeset_id);

-- Historical snapshots retain their own target order and survive membership changes.
CREATE TABLE delivery_changeset_revision_targets (
    organization_id TEXT NOT NULL,
    changeset_id TEXT NOT NULL,
    revision_id TEXT NOT NULL,
    position INT NOT NULL CHECK (position >= 0),
    repository TEXT NOT NULL,
    ref TEXT NOT NULL,
    commit_sha TEXT NOT NULL,
    parent_sha TEXT NOT NULL DEFAULT '',
    base_sha TEXT NOT NULL,
    PRIMARY KEY (organization_id, changeset_id, revision_id, repository),
    UNIQUE (organization_id, changeset_id, revision_id, position),
    FOREIGN KEY (organization_id, changeset_id, revision_id) REFERENCES delivery_changeset_revisions ON DELETE CASCADE
);

CREATE TABLE delivery_changeset_merge_targets (
    organization_id TEXT NOT NULL,
    changeset_id TEXT NOT NULL,
    position INT NOT NULL CHECK (position >= 0),
    repository TEXT NOT NULL,
    target_ref TEXT NOT NULL,
    merge_commit_sha TEXT NOT NULL,
    PRIMARY KEY (organization_id, changeset_id, repository),
    UNIQUE (organization_id, changeset_id, position),
    FOREIGN KEY (organization_id, changeset_id) REFERENCES delivery_changesets ON DELETE CASCADE
);

-- Target snapshots carry the head and base for their own repository. For a
-- legacy revision the single repository and its pins still come from the parent.
CREATE OR REPLACE FUNCTION capture_pipeline_revision() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    captured_revision TEXT;
    repo TEXT;
BEGIN
    IF NEW.commit_sha !~ '^([0-9a-f]{40}|[0-9a-f]{64})$' OR NEW.commit_sha ~ '^0+$' THEN
        RETURN NEW;
    END IF;
    IF TG_TABLE_NAME = 'delivery_changeset_revision_targets' THEN
        captured_revision := NEW.revision_id;
        repo := NEW.repository;
    ELSE
        IF EXISTS (SELECT FROM delivery_changeset_targets t
                   WHERE (t.organization_id,t.changeset_id)=(NEW.organization_id,NEW.changeset_id)) THEN
            RETURN NEW;
        END IF;
        captured_revision := NEW.id;
    END IF;
    INSERT INTO pipeline_trigger_events(binding_id, source)
    SELECT b.id, jsonb_build_object('kind','changeset_revision', 'bindingId',b.id,
           'repository',b.repository, 'changesetId',c.id, 'revisionId',captured_revision,
           'sha',NEW.commit_sha, 'baseSha',NULLIF(NEW.base_sha,''))
    FROM delivery_changesets c JOIN pipeline_trigger_bindings b
        ON (b.organization_id,b.repository)=(c.organization_id,COALESCE(repo,c.repository))
    JOIN pipelines p ON (p.organization_id,p.id)=(b.organization_id,b.pipeline_id)
    JOIN delivery_repositories r ON (r.organization_id,r.slug)=(b.organization_id,b.repository)
    WHERE (c.organization_id,c.id,c.current_revision_id)=(NEW.organization_id,NEW.changeset_id,captured_revision)
        AND b.enabled AND b.tag_pattern IS NULL AND b.branch_pattern IS NULL
        AND NOT p.disabled AND NOT r.actions_disabled AND p.status <> 'archived'
    ON CONFLICT DO NOTHING;
    RETURN NEW;
END;
$$;
CREATE TRIGGER capture_pipeline_revision AFTER INSERT ON delivery_changeset_revision_targets
    FOR EACH ROW EXECUTE FUNCTION capture_pipeline_revision();
