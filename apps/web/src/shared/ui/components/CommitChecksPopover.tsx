import { Check, Clock3, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useInRouterContext } from "react-router-dom";
import type { CommitCheckRun, CommitChecksSummary } from "../../api/identity";
import { useDateFormatting } from "../../i18n/format";
import { Popover } from "./index";

export type CommitCheckStatus = "passed" | "failed" | "pending";

type BadgeSummary = Pick<CommitChecksSummary, "status" | "passed" | "total">;

export function CheckRunStatusIcon({ status }: { status: string }) {
  const state = status === "passed" || status === "succeeded" ? "passed"
    : status === "failed" || status === "cancelled" || status === "timed_out" ? "failed" : "pending";
  const Icon = state === "passed" ? Check : state === "failed" ? X : Clock3;
  return <Icon size={16} aria-hidden="true" className={`af-commit-check__icon af-commit-check__icon--${state}`} />;
}

export function CheckRunTime({ createdAt, completedAt }: { createdAt?: string; completedAt?: string }) {
  const { t } = useTranslation("repositories");
  const { formatDateTime, formatRelativeTime } = useDateFormatting();
  const duration = Math.round((Date.parse(completedAt ?? "") - Date.parse(createdAt ?? "")) / 1000);
  const elapsed = duration >= 60 ? t("actions.duration", { minutes: Math.floor(duration / 60), seconds: duration % 60 })
    : duration >= 0 ? t("actions.seconds", { seconds: duration }) : undefined;
  return createdAt ? <time dateTime={createdAt} title={formatDateTime(createdAt)}>{elapsed ?? formatRelativeTime(createdAt)}</time> : null;
}

export function ChecksBadge({ summary }: { summary: BadgeSummary }) {
  const { t } = useTranslation(["common", "repositories"]);
  if (!summary.total) return null;
  const { status, passed, total } = summary;
  const label = `${t("common:commitBar.checks")} · ${t(`common:commitBar.status.${status}`)} · ${t("repositories:browser.checksPassed", { passed, total })}`;
  return <span className="af-checks-badge" role="img" aria-label={label} title={label}>
    <CheckRunStatusIcon status={status} />{t("repositories:browser.checksCount", { passed, total })}
  </span>;
}

export type CommitChecksPopoverProps = {
  summary: CommitChecksSummary;
  runs?: readonly CommitCheckRun[];
  runHref?: (run: CommitCheckRun) => string | undefined;
};

export function CommitChecksPopover({ summary, runs = summary.runs, runHref }: CommitChecksPopoverProps) {
  const { t } = useTranslation(["common", "pipelines"]);
  const inRouter = useInRouterContext();
  if (!summary.total) return null;
  if (!runs?.length) return <ChecksBadge summary={summary} />;
  const label = t("common:commitBar.checks");
  return <Popover className="af-commit-checks" dismissOnBlur fitViewport topLayer ariaLabel={label}
    triggerAriaLabel={`${label} · ${t(`common:commitBar.status.${summary.status}`)}`}
    triggerClassName="af-commit-checks__trigger" trigger={<ChecksBadge summary={summary} />}>
    <strong>{label}</strong>
    <ul>{runs.map(run => {
      const href = runHref?.(run);
      const detailsLabel = t("common:commitBar.detailsFor", { name: run.name });
      const details = t("common:commitBar.details");
      return <li key={run.run_id}>
        <CheckRunStatusIcon status={run.status} />
        <div className="af-commit-checks__result">
          <strong>{run.name}</strong>
          <span><span>{run.status === "succeeded" ? t("common:commitBar.status.passed") : t(`pipelines:${run.status}`)}</span>
            {" · "}<CheckRunTime createdAt={run.created_at} completedAt={run.completed_at} />
          </span>
        </div>
        {href && (inRouter ? <Link to={href} aria-label={detailsLabel}>{details}</Link> : <a href={href} aria-label={detailsLabel}>{details}</a>)}
      </li>;
    })}</ul>
  </Popover>;
}
