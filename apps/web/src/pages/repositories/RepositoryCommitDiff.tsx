import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { repositoryPreviewAPI } from "../../shared/api/identity";
import { translateError } from "../../shared/api/errors";
import { Button } from "../../shared/ui";
import { RepositoryDiffViewer } from "./RepositoryDiffViewer";

/** Read-only comparison of two pinned Git commits. */
export function RepositoryCommitDiff({ organizationID, repository, base, head }: {
  organizationID: string;
  repository: string;
  base: string;
  head: string;
}) {
  const { t } = useTranslation();
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify([organizationID, repository, base, head, attempt]);
  const [result, setResult] = useState<{ key: string; patch: string } | { key: string; error: string }>();
  useEffect(() => {
    const controller = new AbortController();
    void repositoryPreviewAPI.compare(organizationID, repository, base, head, controller.signal).then(data => {
      if (controller.signal.aborted) return;
      if (data.repository !== repository || data.base_sha !== base || data.head_sha !== head) {
        setResult({ key, error: t("pulls:errors.comparisonChanged") });
      } else {
        setResult({ key, patch: data.patch });
      }
    }, cause => {
      if (!controller.signal.aborted) setResult({ key, error: translateError(cause, t, "pulls:errors.compareFailed") });
    });
    return () => controller.abort();
  }, [organizationID, repository, base, head, key, t]);

  if (result?.key !== key) return <div className="org-loading" role="status">{t("common:status.loading")}</div>;
  if ("error" in result) return <div className="org-error" role="alert">{result.error} <Button onClick={() => setAttempt(value => value + 1)}>{t("pulls:actions.retry")}</Button></div>;
  return <RepositoryDiffViewer patch={result.patch}/>;
}
