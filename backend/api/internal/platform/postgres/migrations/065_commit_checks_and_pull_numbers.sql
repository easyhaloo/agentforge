CREATE INDEX pipeline_runs_repository_sha_idx ON pipeline_runs (
    organization_id,
    (COALESCE(integration->>'repository',trigger_source->>'repository',repository)),
    (COALESCE(integration->>'candidateSHA',trigger_source->>'sha',webhook->>'sha')),
    pipeline_id, created_at DESC, id DESC
);

-- Stable display numbers for PRs. Changeset IDs still identify every PR in API routes.
CREATE SEQUENCE delivery_pull_number_seq AS bigint;
ALTER TABLE delivery_changesets ADD COLUMN pull_number bigint UNIQUE;
WITH numbered AS (
    SELECT organization_id, id FROM delivery_changesets
    WHERE state->'pull_request' IS NOT NULL
    ORDER BY created_at, organization_id, id
)
UPDATE delivery_changesets c SET pull_number=nextval('delivery_pull_number_seq')
FROM numbered n WHERE (c.organization_id,c.id)=(n.organization_id,n.id);
