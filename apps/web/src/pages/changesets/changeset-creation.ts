import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { translateError } from "../../shared/api/errors";
import { repositoryAPI, type PullRequestComparison, type OrganizationSummary, type RepositoryMetadata } from "../../shared/api/identity";

export function createRestriction(organization: OrganizationSummary) {
  if (organization.status && organization.status !== "active") return "changesets:create.organizationReadOnly";
  if (organization.role === "viewer") return "changesets:create.permissionDenied";
}

export function useChangesetRepositories(organizationID?: string) {
  const { t } = useTranslation("changesets");
  const [response, setResult] = useState<({ items: RepositoryMetadata[] } | { cause: unknown }) & { organizationID: string }>();
  const result = response?.organizationID === organizationID ? response : undefined;
  useEffect(() => {
    if (!organizationID) return;
    const controller = new AbortController();
    void repositoryAPI.list(organizationID, controller.signal).then(({ items }) => {
      if (!controller.signal.aborted) setResult({ organizationID, items });
    }, (cause: unknown) => {
      if (!controller.signal.aborted) setResult({ organizationID, cause });
    });
    return () => controller.abort();
  }, [organizationID]);
  return {
    repositories: result && "items" in result ? result.items : undefined,
    repositoryError: result && "cause" in result ? translateError(result.cause, t, "create.repositoriesUnavailable") : undefined,
  };
}

export type BranchPair = { repository: string; base: string; source: string };
export type Preview = PullRequestComparison & { fileCount: number };
export type ComposerRow = { id: number; pair: BranchPair; preview?: Preview | null };

export function branchPair(repository: RepositoryMetadata, source = ""): BranchPair {
  return { repository: repository.slug, base: repository.default_branch, source };
}
