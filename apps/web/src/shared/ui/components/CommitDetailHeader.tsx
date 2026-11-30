import type { ComponentProps } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Link2 } from "lucide-react";
import { CommitAuthorByline } from "./CommitAuthorByline";
import { CommitChecksPopover, type CommitChecksPopoverProps } from "./CommitChecksPopover";
import type { CommitChecksSummary } from "../../api/identity";
import { Button } from "./index";
import { Octicon } from "./Octicon";

type CommitDetailHeaderProps = {
  sha: string;
  title?: string;
  browseTo: string;
  onCopyPermalink: () => void;
  author: ComponentProps<typeof CommitAuthorByline>;
  checks?: CommitChecksSummary | { passed: number; total: number };
  checksRunHref?: CommitChecksPopoverProps["runHref"];
  verified?: boolean;
};

export function CommitDetailHeader({ sha, title, browseTo, onCopyPermalink, author, checks, checksRunHref, verified }: CommitDetailHeaderProps) {
  const { t } = useTranslation("repositories");
  const browseLabel = t("browser.browseAtCommit");
  const copyLabel = t("preview.copyPermalink");
  return <header className="af-commit-detail-header">
    <div className="af-commit-detail-header__top">
      <h2>{title ?? <>{t("diff.commit")} <code title={sha}>{sha.slice(0, 7)}</code></>}</h2>
      <div className="af-commit-detail-header__actions">
        <Link className="af-button af-button--secondary af-button--small" aria-label={browseLabel} title={browseLabel} to={browseTo}>
          <Octicon name="code"/>{t("diff.browseFiles")}
        </Link>
        <Button size="small" variant="ghost" className="af-diff-icon" onClick={onCopyPermalink} aria-label={copyLabel} title={copyLabel}>
          <Link2 size={15} aria-hidden="true"/>
        </Button>
      </div>
    </div>
    <div className="af-commit-detail-header__author">
      <CommitAuthorByline {...author} collapseAuthors/>
      {checks && ("runs" in checks && checks.runs?.length
        ? <CommitChecksPopover summary={checks} runHref={checksRunHref} />
        : <span className="af-commit-detail-header__checks" title={t("browser.checksPassed", checks)}>
          <span aria-hidden="true">·</span><Octicon name="check"/><span>{t("diff.checksCount", checks)}</span>
        </span>)}
      {verified && <span className="af-commit-detail-header__verified">{t("browser.verified")}</span>}
    </div>
  </header>;
}
