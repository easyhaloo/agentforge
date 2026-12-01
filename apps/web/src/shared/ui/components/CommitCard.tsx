import { useId, useState, type ComponentPropsWithoutRef } from "react";
import { Ellipsis, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useInRouterContext } from "react-router-dom";
import { CommitAuthorByline, type CommitAuthor } from "./CommitAuthorByline";
import { CheckRunStatusIcon, CommitChecksPopover, type CommitCheckStatus, type CommitChecksPopoverProps } from "./CommitChecksPopover";
import type { CommitChecksSummary } from "../../api/identity";
import { Popover } from "./index";
import { Octicon } from "./Octicon";

export type CommitCardProps = {
  sha: string;
  subject: string;
  subjectHref?: string;
  noSubjectLabel?: string;
  description?: string;
  showDescriptionLabel?: string;
  hideDescriptionLabel?: string;
  authors: CommitAuthor[];
  authoredLabel: string;
  authoredAt: string;
  authoredTitle?: string;
  checksSummary?: CommitChecksSummary | { label: string; status?: CommitCheckStatus; title?: string };
  checksRunHref?: CommitChecksPopoverProps["runHref"];
  verified?: boolean | { label?: string; summary?: string; keyId?: string; verifiedAt?: string; learnMoreHref?: string; learnMoreLabel?: string };
  compareHref?: string;
  compareLabel?: string;
  detailsHref?: string;
  detailsTooltip?: string;
  onCopySha?: (sha: string) => void;
  copyAriaLabel?: string;
  copyTitle?: string;
  browseHref?: string;
  browseAriaLabel?: string;
  browseTitle?: string;
};

function CardLink({ href, ...props }: ComponentPropsWithoutRef<"a"> & { href: string }) {
  const inRouter = useInRouterContext();
  return inRouter ? <Link to={href} {...props} /> : <a href={href} {...props} />;
}

export function CommitCard({
  sha, subject, subjectHref, noSubjectLabel, description, showDescriptionLabel, hideDescriptionLabel,
  authors, authoredLabel, authoredAt, authoredTitle, checksSummary, checksRunHref, verified, compareHref, compareLabel,
  detailsHref, detailsTooltip, onCopySha, copyAriaLabel, copyTitle, browseHref, browseAriaLabel, browseTitle,
}: CommitCardProps) {
  const { t, i18n } = useTranslation(["repositories", "common"]);
  const [expanded, setExpanded] = useState(false);
  const descriptionId = useId();
  const detailsId = useId();
  const shortSha = sha.slice(0, 7);
  const title = subject || noSubjectLabel || t("repositories:history.noSubject");
  const descriptionLabel = expanded
    ? hideDescriptionLabel ?? t("repositories:browser.hideDescription", { sha: shortSha })
    : showDescriptionLabel ?? t("repositories:browser.showDescription", { sha: shortSha });

  const signature = typeof verified === "object" ? verified : undefined;
  const verifiedLabel = signature?.label ?? t("repositories:browser.verified");
  const verifiedDate = signature?.verifiedAt ? new Date(signature.verifiedAt) : undefined;
  const verifiedDateLabel = verifiedDate && !Number.isNaN(verifiedDate.getTime())
    ? verifiedDate.toLocaleString(i18n?.language, { dateStyle: "medium", timeStyle: "short" })
    : signature?.verifiedAt;
  const detailsLabel = detailsTooltip ?? t("repositories:browser.viewCommitDetails");
  const copyLabel = copyAriaLabel ?? copyTitle ?? t("repositories:browser.copySHA", { sha: shortSha });
  const browseLabel = browseAriaLabel ?? browseTitle ?? t("repositories:browser.browseAtCommit");

  return (
    <div className="af-commit-card">
      <div className="af-commit-card__main">
        <div className="af-commit-card__title">
          {subjectHref ? <CardLink href={subjectHref}>{title}</CardLink> : title}
          {description && <button type="button" className="af-commit-card__toggle" aria-label={descriptionLabel}
            title={descriptionLabel} aria-expanded={expanded} aria-controls={descriptionId} onClick={() => setExpanded(value => !value)}>
            <Ellipsis size={14} aria-hidden="true" />
          </button>}
        </div>
        {description && <pre className="af-commit-card__description" id={descriptionId} hidden={!expanded}>{description}</pre>}
        <div className="af-commit-card__meta">
          <CommitAuthorByline authors={authors} authoredLabel={authoredLabel} authoredAt={authoredAt} authoredTitle={authoredTitle}/>
          {checksSummary && ("label" in checksSummary
            ? <span className="af-commit-card__checks" title={checksSummary.title}>
              <span aria-hidden="true">·</span><CheckRunStatusIcon status={checksSummary.status ?? "passed"} />{checksSummary.label}
            </span>
            : <CommitChecksPopover summary={checksSummary} runHref={checksRunHref} />)}
        </div>
      </div>
      <div className="af-commit-card__actions">
        {verified && (signature && (signature.summary || signature.keyId || signature.verifiedAt || signature.learnMoreHref)
          ? <Popover trigger={verifiedLabel} ariaLabel={verifiedLabel} triggerClassName="af-commit-card__verified">
            {dismiss => <>
              <div className="af-commit-card__signature-heading">
                <strong>{t("repositories:browser.verifiedSignature")}</strong>
                <button type="button" className="af-commit-card__action af-commit-card__icon-action"
                  onClick={dismiss} aria-label={t("common:actions.close")}><X size={16} aria-hidden="true" /></button>
              </div>
              {signature.summary && <p>{signature.summary}</p>}
              {(signature.keyId || signature.verifiedAt) && <dl className="af-commit-card__signature-meta">
                {signature.keyId && <div><dt>{t("repositories:browser.gpgKeyId")}</dt><dd><code>{signature.keyId}</code></dd></div>}
                {signature.verifiedAt && <div><dt>{t("repositories:browser.verifiedOn")}</dt>
                  <dd><time dateTime={signature.verifiedAt}>{verifiedDateLabel}</time></dd></div>}
              </dl>}
              {signature.learnMoreHref && <CardLink href={signature.learnMoreHref}>{signature.learnMoreLabel ?? t("repositories:browser.learnMore")}</CardLink>}
            </>}
          </Popover>
          : <span className="af-commit-card__verified">{verifiedLabel}</span>)}
        {compareHref && <CardLink className="af-commit-card__compare" href={compareHref}>{compareLabel ?? t("repositories:browser.compareCommit")}</CardLink>}
        <span className="af-commit-card__controls">
          {detailsHref ? <span className="af-commit-card__details">
            <CardLink className="af-commit-card__sha af-commit-card__action" href={detailsHref} aria-describedby={detailsId}>{shortSha}</CardLink>
            <span className="af-commit-card__tooltip" role="tooltip" id={detailsId}>{detailsLabel}</span>
          </span> : <code className="af-commit-card__sha">{shortSha}</code>}
          {onCopySha && <button type="button" className="af-commit-card__action af-commit-card__icon-action"
            aria-label={copyLabel} title={copyTitle ?? copyLabel} onClick={() => onCopySha(sha)}><Octicon name="copy" /></button>}
          {browseHref && <CardLink className="af-commit-card__action af-commit-card__icon-action" href={browseHref}
            aria-label={browseLabel} title={browseTitle ?? browseLabel}><Octicon name="code" /></CardLink>}
        </span>
      </div>
    </div>
  );
}
