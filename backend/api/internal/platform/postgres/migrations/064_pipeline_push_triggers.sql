-- Keep push, tag, schedule, and changeset bindings mutually exclusive.
ALTER TABLE pipeline_trigger_bindings ADD COLUMN branch_pattern text;
ALTER TABLE pipeline_trigger_bindings ADD CHECK (
    branch_pattern IS NULL OR (repository IS NOT NULL AND tag_pattern IS NULL AND
        octet_length(branch_pattern) BETWEEN 1 AND 128 AND branch_pattern !~ '[[:cntrl:]]'));
CREATE UNIQUE INDEX pipeline_trigger_push_binding ON pipeline_trigger_bindings(organization_id,pipeline_id)
    WHERE enabled AND branch_pattern IS NOT NULL;
CREATE INDEX pipeline_trigger_push_repo ON pipeline_trigger_bindings(organization_id,repository)
    WHERE enabled AND branch_pattern IS NOT NULL;
-- Deduplicate journal replays while allowing later pushes that revisit the same branch and SHA.
CREATE UNIQUE INDEX pipeline_trigger_push_event ON pipeline_trigger_events(binding_id,(source->>'pushId'),(source->>'ref'))
    WHERE source->>'kind'='push';

CREATE OR REPLACE FUNCTION capture_pipeline_revision() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE active_revision jsonb := NEW.state->'revisions'->-1;
BEGIN
    IF active_revision->>'id' IS NULL OR coalesce(active_revision->>'commit_sha','') !~ '^([0-9a-f]{40}|[0-9a-f]{64})$' OR active_revision->>'commit_sha' ~ '^0+$' OR (TG_OP='UPDATE' AND OLD.state->'revisions'->-1->>'id'=active_revision->>'id') THEN RETURN NEW; END IF;
    INSERT INTO pipeline_trigger_events(binding_id,source)
        SELECT b.id,jsonb_build_object('kind','changeset_revision','bindingId',b.id,'repository',NEW.repository,
               'changesetId',NEW.id,'revisionId',active_revision->>'id','sha',active_revision->>'commit_sha','baseSha',active_revision->>'base_sha')
        FROM pipeline_trigger_bindings b JOIN pipelines p ON (p.organization_id,p.id)=(b.organization_id,b.pipeline_id)
        JOIN delivery_repositories r ON (r.organization_id,r.slug)=(b.organization_id,b.repository)
        WHERE b.enabled AND NOT p.disabled AND NOT r.actions_disabled AND p.status<>'archived'
            AND b.organization_id=NEW.organization_id AND b.repository=NEW.repository
            AND b.tag_pattern IS NULL AND b.branch_pattern IS NULL
        ON CONFLICT DO NOTHING;
    RETURN NEW;
END $$;
