import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ChangesetHovercard, CommitMetaHovercard } from "./CommitMetaHovercard";
import { Button } from "./index";
import { BorderBox, BorderBoxRow, BranchChip, DiffStat } from "./primer";
import { Octicon } from "./Octicon";

type CommitReference = { number: number; kind: "issue" | "pull"; to: string };
type CommitMessageCardProps = {
  sha: string;
  subject: string;
  body?: string;
  branch?: string;
  references?: CommitReference[];
  subjectIssueTo?: (number: number) => string;
  referenceError?: string;
  parents?: { sha: string; to: string }[];
  base?: string;
  stats?: { count: number; additions: number; deletions: number };
  onCopySHA: (sha: string) => void;
};

export function CommitMessageCard({ sha, subject, body, branch, references = [], subjectIssueTo, referenceError, parents = [], base, stats, onCopySHA }: CommitMessageCardProps) {
  const { t } = useTranslation("repositories");
  const shortSha = sha.slice(0, 7);
  const copyLabel = t("browser.copySHA", { sha: shortSha });
  const parentLabel = t("browser.parentCommit");
  const subjectParts = subject.split(/(#\d+\b)/g);
  return <BorderBox className="af-commit-message-card">
    <BorderBoxRow className="af-commit-message-card__message">
      <h3>{subject ? subjectParts.map((part, index) => {
        if (index % 2 === 0) return part;
        const number = Number(part.slice(1));
        if (!Number.isSafeInteger(number) || number < 1) return part;
        const reference = references.find(item => item.number === number && item.kind === "pull")
          ?? references.find(item => item.number === number);
        const to = reference?.to ?? subjectIssueTo?.(number);
        return to ? <Link key={index} to={to}>{part}</Link> : part;
      }) : t("history.noSubject")}</h3>
      {body && <pre>{body}</pre>}
    </BorderBoxRow>
    <BorderBoxRow className="af-commit-message-card__meta">
      <div className="af-commit-message-card__branch">
        {branch && <><Octicon name="git-branch"/><BranchChip>{branch}</BranchChip></>}
        {referenceError && <span role="status">{referenceError}</span>}
        {references.length > 0 && <ul aria-label={t("browser.linkedIssues")}>
          {references.map(({ kind, number, to }) => {
            const label = t(kind === "issue" ? "diff.issueSummary" : "diff.pullSummary", { number });
            return <li key={`${kind}:${number}`}>(<ChangesetHovercard ariaLabel={label} title={label} trigger={<Link to={to}>#{number}</Link>}/>)</li>;
          })}
        </ul>}
      </div>
      <div className="af-commit-message-card__identity">
        {base ? <span>{t("compare.range", { base: base.slice(0, 12), head: sha.slice(0, 12) })}</span>
          : parents.length > 0 && <span className="af-commit-message-card__parents">
            {t("diff.parents", { count: parents.length })}
            {parents.map(parent => <CommitMetaHovercard key={parent.sha} title={parentLabel} reference={parent.sha} ariaLabel={parentLabel}
              trigger={<Link to={parent.to}><code title={parent.sha}>{parent.sha.slice(0, 7)}</code></Link>}/>)}
          </span>}
        <span>{t("diff.commitIdentifier")} <code title={sha}>{shortSha}</code></span>
        <Button size="small" variant="ghost" className="af-diff-icon" aria-label={copyLabel} title={copyLabel} onClick={() => onCopySHA(sha)}>
          <Octicon name="copy"/>
        </Button>
      </div>
    </BorderBoxRow>
    {stats && <BorderBoxRow className="af-commit-message-card__stats">
      <strong>{t("diff.filesChanged", { count: stats.count })}</strong><DiffStat additions={stats.additions} deletions={stats.deletions}/>
    </BorderBoxRow>}
  </BorderBox>;
}
