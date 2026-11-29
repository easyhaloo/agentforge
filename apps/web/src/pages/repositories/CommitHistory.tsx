import { useEffect, useState, type ReactNode } from "react";
import { GitCommitHorizontal, Link2, Users } from "lucide-react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { repositoryPreviewAPI, type RepositoryCommit } from "../../shared/api/identity";
import { translateError } from "../../shared/api/errors";
import { formatDate as formatDateInTimeZone, useDateFormatting } from "../../shared/i18n/format";
import { Button, CalendarPicker, CommitCard, UserPicker, type CommitAuthor, type ProfileMetaItem } from "../../shared/ui";

type Props = {
  organizationID: string; repository: string; refName: string;
  makeQuery: (params: Record<string, string>) => string;
  referencePicker: ReactNode; author: string; day: string;
  onFilter: (author: string, day: string) => void;
  onCopy: (sha: string) => void; onCopySHA: (sha: string) => void;
};

// ponytail: The history API caps results at 100. Add cursor paging on the server for older commits.
const historyLimit = 100;

function commitAuthorNames(commit: RepositoryCommit) {
  return [...new Set([commit.author, ...(commit.co_authors ?? [])])].filter(Boolean);
}

export function commitAuthors(commit: RepositoryCommit, t: TFunction<"repositories">, onClick?: (name: string) => void): CommitAuthor[] {
  return commitAuthorNames(commit).map(name => {
    const details = commit.author_profiles?.[name];
    const metaItems: ProfileMetaItem[] = [];
    if (details?.location) metaItems.push({ icon: "location", text: details.location });
    metaItems.push({ icon: "commit", text: t("repositories:browser.committedToRepo") });
    for (const { kind, label, href } of details?.memberships ?? []) {
      const text = t("repositories:browser.memberOf", { name: label });
      metaItems.push(href ? { icon: kind, text: "", linkText: text, href } : { icon: kind, text });
    }
    return {
      name, avatarUrl: details?.avatar_url, onClick: onClick ? () => onClick(name) : undefined,
      profile: { name: details?.name || name, avatarId: name, avatarUrl: details?.avatar_url,
        handle: details?.handle, bio: details?.bio, status: details?.status, metaItems },
    };
  });
}

export function CommitHistory({ organizationID, repository, refName, makeQuery, referencePicker, author, day, onFilter, onCopy, onCopySHA }: Props) {
  const { t } = useTranslation("repositories");
  const { formatDate, formatDateTime, formatRelativeTime, formatCalendarDay, formatISOCalendarDay } = useDateFormatting();
  const [history, setHistory] = useState<{ commit_sha: string; items: RepositoryCommit[] }>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void repositoryPreviewAPI.history(organizationID, repository, refName, historyLimit)
      .then(result => { if (active) setHistory(result); })
      .catch(cause => { if (active) setError(translateError(cause, t, "repositories:feedback.historyFailed")); });
    return () => { active = false; };
  }, [organizationID, repository, refName, t]);

  const commits = history?.items ?? [];
  const datedCommits = commits.map(commit => ({ commit, date: formatISOCalendarDay(commit.authored_at) }));
  // Read legacy links as well, and write ISO days on the next filter change.
  const selectedDay = /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : day
    ? datedCommits.find(({ commit }) => formatCalendarDay(commit.authored_at) === day)?.date ?? ""
    : "";
  const activeDay = selectedDay || day;
  const dates = new Map<string, string>();
  const groups = new Map<string, RepositoryCommit[]>();
  for (const { commit, date } of datedCommits) {
    if ((author && !commitAuthorNames(commit).includes(author)) || (activeDay && date !== activeDay)) continue;
    if (!groups.has(date)) {
      dates.set(date, formatDate(commit.authored_at));
      groups.set(date, []);
    }
    groups.get(date)?.push(commit);
  }
  const authors = [...new Set(commits.flatMap(commitAuthorNames))].sort((a, b) => a.localeCompare(b));
  return <section className="repo-history" aria-labelledby="repo-history-title">
    <h2 id="repo-history-title" className="repo-view-title">{t("repositories:history.listTitle")}</h2>
    <div className="repo-toolbar repo-history-toolbar">
      {referencePicker}
      {history && <div className="repo-toolbar repo-history-filters">
        <UserPicker
          items={authors.map(name => ({ id: name, label: name }))}
          value={author || null} onChange={value => onFilter(value ?? "", activeDay)}
          placeholderLabel={t("repositories:history.allUsers")}
          searchPlaceholder={t("repositories:history.findAuthor")}
          emptyLabel={t("repositories:history.noAuthors")}
          resetLabel={t("repositories:history.resetAuthor")}
          ariaLabel={t("repositories:browser.filterAuthor")}
          triggerIcon={<Users size={16} strokeWidth={1.75} aria-hidden="true" />}
        />
        <CalendarPicker
          value={selectedDay || null} onChange={value => onFilter(author, value ?? "")}
          placeholderLabel={t("repositories:history.allTime")}
          selectedLabel={selectedDay ? formatDateInTimeZone(`${selectedDay}T00:00:00Z`, "UTC") : undefined}
          clearLabel={t("repositories:history.clearDate")} todayLabel={t("repositories:history.today")}
          ariaLabel={t("repositories:browser.filterDate")}
        />
        <Button size="small" onClick={() => onCopy(history.commit_sha)} aria-label={t("repositories:preview.copyPermalink")} title={t("repositories:preview.copyPermalink")}><Link2 size={16} strokeWidth={1.75} aria-hidden="true"/></Button>
      </div>}
    </div>
    {commits.length === historyLimit && <p className="repo-meta">{t("repositories:browser.historyLimit", { count: historyLimit })}</p>}
    {error ? <p className="org-error" role="alert">{error}</p> : !history ? <p className="repo-empty" role="status">{t("repositories:browser.historyLoading")}</p>
      : groups.size === 0 ? <p className="repo-empty">{t("repositories:browser.historyEmpty")}</p>
      : <div className="repo-timeline">{Array.from(groups, ([date, items]) => <div className="repo-timeline-group" key={date}>
        <h3><GitCommitHorizontal size={16} strokeWidth={1.75} aria-hidden="true"/>{t("repositories:browser.commitsOn", { date: dates.get(date) })}</h3>
        <ol className="repo-panel repo-rows">{items.map(commit => {
          const shortSha = commit.sha.slice(0, 7);
          const detailsHref = makeQuery({ change: commit.sha, author, day });
          const copyLabel = t("repositories:browser.copySHA", { sha: shortSha });
          const browseLabel = t("repositories:browser.browseAtCommit");
          const { verification, checks } = commit;
          const verified = verification?.verified ?? commit.verified;
          const hasSignatureDetails = verification && (verification.reason || verification.key_id || verification.verified_at);
          return <li className="repo-row repo-history-row" key={commit.sha}>
            <CommitCard
              sha={commit.sha} subject={commit.subject} subjectHref={detailsHref}
              description={commit.body}
              authors={commitAuthors(commit, t, name => onFilter(name, activeDay))}
              authoredLabel={t("repositories:browser.authoredOn", { date: formatRelativeTime(commit.authored_at) })}
              authoredAt={commit.authored_at} authoredTitle={formatDateTime(commit.authored_at)}
              checksSummary={checks && {
                label: t("repositories:browser.checksCount", { passed: checks.passed, total: checks.total }),
                status: checks.passed === checks.total ? "passed" : "pending",
                title: t("repositories:browser.checksPassed", { passed: checks.passed, total: checks.total }),
              }}
              verified={verified && hasSignatureDetails ? {
                summary: verification.reason && verification.reason !== "valid"
                  ? verification.reason : t("repositories:browser.verifiedSignatureSummary"),
                keyId: verification.key_id,
                verifiedAt: verification.verified_at,
              } : verified}
              compareHref={commit.sha !== history.commit_sha ? makeQuery({ change: history.commit_sha, base: commit.sha, author, day }) : undefined}
              compareLabel={t("repositories:history.compareToCurrent")}
              detailsHref={detailsHref} detailsTooltip={t("repositories:browser.viewCommitDetails")}
              onCopySha={onCopySHA} copyAriaLabel={copyLabel} copyTitle={copyLabel}
              browseHref={makeQuery({ commit: commit.sha })} browseAriaLabel={browseLabel} browseTitle={browseLabel}
            />
          </li>;
        })}</ol>
      </div>)}</div>}
  </section>;
}
