import { useTranslation } from "react-i18next";
import { useDateFormatting } from "../../shared/i18n/format";
import type { RepositoryCommit } from "../../shared/api/identity";
import { CommitCard } from "../../shared/ui";

export function PullRequestCommitsTab({ commits, truncated, commitHref, runHref }: {
  commits: RepositoryCommit[];
  truncated: boolean;
  commitHref: (sha: string) => string;
  runHref: (runID: string) => string;
}) {
  const { t } = useTranslation("pulls");
  const { formatDateTime } = useDateFormatting();

  return <div className="pull-commits-tab card">
    <div className="pull-commits-header">
      <h3>{t("pulls:commits.title")}</h3>
      <p>{truncated ? t("pulls:commits.truncated", { count: commits.length }) : t("pulls:commits.count", { count: commits.length })}</p>
    </div>
    {commits.length === 0 ? (
      <p className="text-muted">{t("pulls:commits.noCommits")}</p>
    ) : (
      <div className="pull-commit-list">
        {commits.map(commit => (
          <CommitCard key={commit.sha} sha={commit.sha} subject={commit.subject} authors={[{ name: commit.author }]}
            authoredAt={commit.authored_at} authoredLabel={formatDateTime(commit.authored_at)}
            detailsHref={commitHref(commit.sha)} checksSummary={commit.checks} checksRunHref={run => runHref(run.run_id)}/>
        ))}
      </div>
    )}
  </div>;
}
