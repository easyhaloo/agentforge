import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AlertCircle, CheckCircle2, List, User, MessageSquare } from "lucide-react";
import { BorderBox, Button, FilterMenu, ListFilterHeader, QualifierSearchBar, parseSearchQuery } from "../../shared/ui";
import type { OrganizationSummary } from "../../shared/api/identity";
import { issuesAPI, type IssueListParams, type IssuePage } from "../../shared/api/issues";
import { translateError } from "../../shared/api/errors";
import { useDateFormatting } from "../../shared/i18n/format";
import { issueTemplatePath, issueDetailPath } from "../../shared/routing";
import { useListSearch } from "../../shared/routing/list-search";
import "./repositories.css";

type IssueFilterType = "open" | "closed" | "all" | "assigned" | "created";

const issueAliases = { state: "state", author: "author", label: "label", milestone: "milestone", assignee: "assignee", sort: "sort" };
const issueQualifiers = Object.keys(issueAliases);
const issueSorts = {
  "updated-desc": { sort: "updated", direction: "desc", label: "recentlyUpdated" },
  "created-desc": { sort: "created", direction: "desc", label: "newest" },
  "created-asc": { sort: "created", direction: "asc", label: "oldest" },
  "comments-desc": { sort: "comments", direction: "desc", label: "mostCommented" },
} as const;

function issueFilter(state: string | undefined): IssueFilterType {
  return state === "closed" || state === "all" || state === "assigned" || state === "created" ? state : "open";
}

interface RepositoryIssuesProps {
  organization: OrganizationSummary;
  repository?: string;
  organizationHandle: string;
  currentUser: string;
}

export function RepositoryIssues({ organization, repository, organizationHandle, currentUser }: RepositoryIssuesProps) {
  const { t } = useTranslation("repositories");
  const { formatDateTime, formatRelativeTime } = useDateFormatting();
  const search = useListSearch(issueAliases);
  const { text, qualifiers } = parseSearchQuery(search.query, issueQualifiers);
  const draft = parseSearchQuery(search.draft, issueQualifiers).qualifiers;
  const activeFilter = issueFilter(qualifiers.state?.at(-1));
  const draftFilter = issueFilter(draft.state?.at(-1));
  const author = qualifiers.author?.at(-1);
  const label = qualifiers.label?.at(-1);
  const milestone = qualifiers.milestone?.at(-1);
  const assignee = qualifiers.assignee?.at(-1);
  const sortValue = qualifiers.sort?.at(-1);
  const ordering = Object.entries(issueSorts).find(([key]) => key === sortValue)?.[1] ?? issueSorts["updated-desc"];

  const [result, setResult] = useState<IssuePage>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [requestVersion, setRequestVersion] = useState(0);
  const perPage = 30;
  const requestedOffset = Number(search.params.get("offset"));
  const page = Number.isSafeInteger(requestedOffset) && requestedOffset > 0 ? Math.floor(requestedOffset / perPage) + 1 : 1;

  function setPage(nextPage: number) {
    const params = new URLSearchParams(search.params);
    params.set("offset", String((nextPage - 1) * perPage));
    search.setParams(params);
  }

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");

    const params: IssueListParams = {
      repository,
      include_filter_options: Boolean(repository),
      state: activeFilter === "open" || activeFilter === "closed" ? activeFilter : undefined,
      created_by: activeFilter === "created" || author === "me" ? currentUser : author,
      assignee: activeFilter === "assigned" || assignee === "me" ? currentUser : assignee,
      labels: label,
      milestone,
      q: text,
      sort: ordering.sort,
      direction: ordering.direction,
      limit: perPage,
      offset: (page - 1) * perPage,
    };

    void issuesAPI.list(organization.id, params).then((data) => {
      if (active) setResult(data);
    }).catch((cause) => {
      if (!active) return;
      setResult(undefined);
      setError(translateError(cause, t, "repositories:issues.loadFailed"));
    }).finally(() => {
      if (active) setLoading(false);
    });

    return () => { active = false; };
  }, [organization.id, repository, activeFilter, text, author, label, milestone, assignee, ordering, page, currentUser, requestVersion, t]);

  const issues = result?.items ?? [];
  const totalIssues = result?.total ?? 0;
  const openCount = result?.open_total ?? 0;
  const closedCount = result?.closed_total ?? 0;

  function options(values: string[], selected?: string) {
    return [...new Set(selected ? [...values, selected] : values)].sort().map(value => ({ label: value, value }));
  }

  function changeState(next: IssueFilterType) {
    search.select("state", next === "open" ? null : next);
  }

  return (
    <div className="issues-tab-content">
      <div className="issues-tab-layout">
        <aside className="issues-sidebar">
          <nav className="issues-nav" aria-label={t("issues.views")}>
            <Button
              onClick={() => changeState(activeFilter === "all" ? "all" : "open")}
              aria-pressed={activeFilter === "open" || activeFilter === "closed" || activeFilter === "all"}
              variant="ghost"
              className="af-action-row issues-nav-item"
            >
              <List size={16} aria-hidden="true" />
              {t("issues.allIssues")}
            </Button>
            {currentUser && (
              <>
                <Button
                  onClick={() => changeState("assigned")}
                  aria-pressed={activeFilter === "assigned"}
                  variant="ghost"
                  className="af-action-row issues-nav-item"
                >
                  <User size={16} aria-hidden="true" />
                  <span>{t("issues.assignedToMe")}</span>
                </Button>
                <Button
                  onClick={() => changeState("created")}
                  aria-pressed={activeFilter === "created"}
                  variant="ghost"
                  className="af-action-row issues-nav-item"
                >
                  <User size={16} aria-hidden="true" />
                  <span>{t("issues.createdByMe")}</span>
                </Button>
              </>
            )}
          </nav>
        </aside>
        <div className="issues-main">
          {repository && <h2 className="issues-heading">{t("sections.issues")}</h2>}
          <QualifierSearchBar value={search.draft} onChange={search.setDraft} onSearch={search.submit}
            placeholder={t("issues.searchPlaceholder")} allowedQualifiers={issueQualifiers}
            trailingAction={repository && organization.role !== "viewer" && <Link to={issueTemplatePath(organizationHandle, repository)} className="af-button af-button--primary af-button--middle">
              {t("issues.newIssue")}
            </Link>} />
          <BorderBox className="issues-results" role="region" aria-label={t("issues.results")} aria-busy={loading}>
            <ListFilterHeader states={[
              { key: "all", label: t("issues.allStates"), count: openCount + closedCount, active: draftFilter === "all", onClick: () => changeState("all") },
              { key: "open", label: t("issues.openIssues"), count: openCount, icon: <AlertCircle size={16} aria-hidden="true" />, active: draftFilter === "open", onClick: () => changeState("open") },
              { key: "closed", label: t("issues.closedIssues"), count: closedCount, icon: <CheckCircle2 size={16} aria-hidden="true" />, active: draftFilter === "closed", onClick: () => changeState("closed") },
            ]} filters={repository && ([
              { key: "author", label: t("issues.author"), title: t("issues.filterByAuthor"), values: result?.filter_options?.authors, disabled: draftFilter === "created" },
              { key: "label", label: t("issues.label"), title: t("issues.filterByLabel"), values: result?.filter_options?.labels },
              { key: "milestone", label: t("issues.milestone"), title: t("issues.filterByMilestone"), values: result?.filter_options?.milestones },
              { key: "assignee", label: t("issues.assignee"), title: t("issues.filterByAssignee"), values: result?.filter_options?.assignees, disabled: draftFilter === "assigned" },
            ].map(({ key, label, title, values, disabled }) => {
              const selected = draft[key]?.at(-1);
              return <FilterMenu key={key} label={label} title={title} searchable disabled={disabled}
                options={options(values ?? [], selected)} value={selected ?? ""} clearLabel={t("common:listSearch.clear")}
                onChange={value => search.select(key, value || null)} />;
            }))} sort={<FilterMenu label={t("common:listSearch.sort")} title={t("issues.sortBy")}
              value={draft.sort?.at(-1) ?? "updated-desc"}
              options={Object.entries(issueSorts).map(([value, option]) => ({ value, label: t(`issues.${option.label}`) }))}
              onChange={value => search.select("sort", value === "updated-desc" ? null : value)} />} />
            {loading ? (
              <p role="status" className="issues-message">{t("common:components.loading")}</p>
            ) : error ? (
              <div className="issues-message">
                <p role="alert" className="org-error">{error}</p>
                <Button variant="secondary" onClick={() => setRequestVersion(version => version + 1)}>{t("app:organizationGate.retry")}</Button>
              </div>
            ) : issues.length === 0 ? (
              <p className="issues-message">{t("issues.noIssues")}</p>
            ) : (
              <ul className="issues-list" role="list">
                {issues.map((issue) => (
                  <li key={issue.id} className="issue-list-item">
                    {issue.state === "open" ? (
                      <AlertCircle size={16} className="issue-icon-open" role="img" aria-label={t("issues.state.open")} aria-hidden={activeFilter === "all"} />
                    ) : (
                      <CheckCircle2 size={16} className="issue-icon-closed" role="img" aria-label={t("issues.state.closed")} aria-hidden={activeFilter === "all"} />
                    )}
                    <div className="issue-title-cell">
                      <div className="issue-title-row">
                        <Link className="repo-link issue-title-link" to={issueDetailPath(organizationHandle, issue.repository, issue.number)}>{issue.title}</Link>
                        {issue.issue_type && <span className="issue-label">{t(`issues.type.${issue.issue_type}`)}</span>}
                        {issue.labels.map((label) => (
                          <span key={label.id} className="issue-label" style={{ borderColor: `#${label.color}` }}>{label.name}</span>
                        ))}
                      </div>
                      <div className="issue-meta-row">
                        <span>{!repository && issue.repository}#{issue.number}</span>
                        {activeFilter === "all" && <span>{t(issue.state === "open" ? "issues.state.open" : "issues.state.closed")}</span>}
                        <span>{issue.created_by}</span>
                        <time dateTime={issue.updated_at} title={formatDateTime(issue.updated_at)}>{formatRelativeTime(issue.updated_at)}</time>
                        {issue.assignees.length > 0 && (
                          <span className="issue-assignee" title={t("issues.assignees")}>
                            <User size={14} aria-hidden="true" />
                            {issue.assignees[0].user_id}{issue.assignees.length > 1 && ` +${issue.assignees.length - 1}`}
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="issue-comments" role="img" aria-label={t("issues.detail.commentCount", { count: issue.comments })}>
                      <MessageSquare size={14} aria-hidden="true" />
                      {issue.comments}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </BorderBox>
          {!loading && !error && <div className="issues-footer">
            <span>
              {t("issues.showingCount", { count: issues.length, total: totalIssues })}
            </span>
            {totalIssues > perPage && (
              <div className="issues-pagination">
                <Button disabled={page <= 1} onClick={() => setPage(page - 1)}>
                  {t("common:actions.previous")}
                </Button>
                <span>
                  {t("issues.page", { current: page, total: Math.ceil(totalIssues / perPage) })}
                </span>
                <Button
                  disabled={page >= Math.ceil(totalIssues / perPage)}
                  onClick={() => setPage(page + 1)}
                >
                  {t("common:actions.next")}
                </Button>
              </div>
            )}
          </div>}
        </div>
      </div>
    </div>
  );
}
