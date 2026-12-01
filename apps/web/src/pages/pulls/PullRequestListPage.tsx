import { useEffect, useState } from "react";
import { GitMerge, GitPullRequest, GitPullRequestClosed, MessageSquare, Plus } from "lucide-react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { changesetAPI, type ChangesetPage, type OrganizationSummary, type StoredChangeset } from "../../shared/api/identity";
import { translateError } from "../../shared/api/errors";
import { pullRequestPath, pullRequestComparePath } from "../../shared/routing";
import { useListSearch } from "../../shared/routing/list-search";
import { BorderBox, Button, ChecksBadge, CounterLabel, FilterMenu, ListFilterHeader, QualifierSearchBar, parseSearchQuery } from "../../shared/ui";
import { readChangesetSort, useChangesetPeople, useChangesetSortOptions } from "../../features/changesets/list-filters";
import { currentChangesetGates } from "../../features/changesets/current-gates";
import "./list-compare.css";

type Props = { organization: OrganizationSummary; repository: string; handle: string };
const aliases = { is: "state", author: "author", review: "reviewer", sort: "sort" };
const keys = Object.keys(aliases);
const pageSize = 20;

function pullRequestState(pr: StoredChangeset): "open" | "closed" | "merged" {
  if (pr.status === "merged") return "merged";
  if (pr.status === "closed" || pr.changeset.pull_request?.closed) return "closed";
  return "open";
}

export function PullRequestListPage({ organization, repository, handle }: Props) {
  const { t } = useTranslation(["pulls", "common"]);
  const search = useListSearch(aliases);
  const { text, qualifiers } = parseSearchQuery(search.query, keys);
  const draft = parseSearchQuery(search.draft, keys).qualifiers;
  const state = qualifiers.is?.at(-1) === "closed" ? "closed" : "open";
  const author = qualifiers.author?.at(-1);
  const reviewer = qualifiers.review?.at(-1);
  const sort = readChangesetSort(qualifiers.sort?.at(-1));
  const requestedOffset = Number(search.params.get("offset"));
  const offset = Number.isSafeInteger(requestedOffset) && requestedOffset > 0 ? requestedOffset : 0;
  const [page, setPage] = useState<ChangesetPage>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [requestVersion, setRequestVersion] = useState(0);
  const people = useChangesetPeople(organization.id);
  const sortOptions = useChangesetSortOptions();
  const self = { value: "me", label: t("common:listSearch.me") };

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    void changesetAPI.list(organization.id, { repository, kind: "pr", state, q: Array.from(text).slice(0, 200).join(""), author, reviewer, sort, offset }, controller.signal)
      .then(result => { if (!controller.signal.aborted) setPage(result); })
      .catch(cause => { if (!controller.signal.aborted) setError(translateError(cause, t, "pulls:errors.loadFailed")); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [organization.id, repository, state, text, author, reviewer, sort, offset, requestVersion, t]);

  const changePage = (nextOffset: number) => {
    const params = new URLSearchParams(search.params);
    if (nextOffset) params.set("offset", String(nextOffset));
    else params.delete("offset");
    search.setParams(params);
  };
  const items = page?.items ?? [];
  const total = page?.total ?? 0;
  const authors = [...new Map([...items.map(item => ({ value: item.changeset.created_by, label: item.changeset.created_by })), ...people].map(person => [person.value, person])).values()];
  const draftState = draft.is?.at(-1) === "closed" ? "closed" : "open";

  return <section className="af-pr-list" aria-label={t("pulls:list.title")}>
    <QualifierSearchBar value={search.draft} onChange={search.setDraft} onSearch={search.submit}
      placeholder={t("pulls:list.searchPlaceholder")} allowedQualifiers={keys}
      presets={[
        { label: t("pulls:list.openPulls"), query: "is:open" },
        { label: t("pulls:list.closedPulls"), query: "is:closed" },
        { label: t("pulls:list.assignedToMe"), query: "is:open review:me" },
      ]}
      trailingAction={<Link className="af-button af-button--primary af-button--middle" to={pullRequestComparePath(handle, repository)}>
        <Plus size={16} aria-hidden="true" /> {t("pulls:list.newPullRequest")}
      </Link>} />
    <BorderBox aria-busy={loading}>
      <ListFilterHeader states={[
        { key: "open", label: t("common:listSearch.open"), count: page?.open_count, icon: <GitPullRequest size={16} aria-hidden="true" />, active: draftState === "open", onClick: () => search.select("is", "open") },
        { key: "closed", label: t("common:listSearch.closed"), count: page?.closed_count, icon: <GitPullRequestClosed size={16} aria-hidden="true" />, active: draftState === "closed", onClick: () => search.select("is", "closed") },
      ]} filters={<>
        <FilterMenu label={t("common:listSearch.author")} options={[self, ...authors]} value={draft.author?.at(-1) ?? ""}
          onChange={value => search.select("author", value || null)} searchable clearLabel={t("common:listSearch.clear")} />
        <FilterMenu label={t("common:listSearch.reviews")} options={[{ ...self, label: t("pulls:list.assignedToMe") }, ...people]} value={draft.review?.at(-1) ?? ""}
          onChange={value => search.select("review", value || null)} searchable clearLabel={t("common:listSearch.clear")} />
      </>} sort={<FilterMenu label={t("common:listSearch.sort")} options={sortOptions} value={readChangesetSort(draft.sort?.at(-1)) ?? "updated-desc"}
        onChange={value => search.select("sort", value)} />} />

      {loading ? (
        <div className="org-loading" role="status">{t("common:status.loading")}</div>
      ) : error ? (
        <div className="af-pr-list__empty">
          <p className="org-error" role="alert">{error}</p>
          <Button onClick={() => setRequestVersion(version => version + 1)}>{t("common:actions.retry")}</Button>
        </div>
      ) : items.length === 0 ? (
        <div className="af-pr-list__empty">
          <GitPullRequest size={24} aria-hidden="true" />
          <h2>{state === "open" ? t("pulls:list.emptyOpen") : t("pulls:list.emptyClosed")}</h2>
        </div>
      ) : (
        <ul className="af-pr-list__items">
          {items.map(pr => {
            const prData = pr.changeset.pull_request;
            if (!prData) return null;
            const status = pullRequestState(pr);
            const StateIcon = status === "merged" ? GitMerge : status === "closed" ? GitPullRequestClosed : GitPullRequest;
            const { evaluation } = currentChangesetGates(pr.changeset);
            const checks = evaluation?.status === "passed" ? t("pulls:checks.passed") :
              evaluation?.status === "failed" ? t("pulls:checks.failed") :
              evaluation?.status === "running" || evaluation?.status === "pending" ? t("pulls:checks.pending") : t("pulls:checks.noEvaluation");
            const commentCount = prData.comments?.length ?? 0;
            return <li key={pr.changeset.id}>
              <Link className="af-pr-list__row" to={pullRequestPath(handle, repository, pr.changeset.id)}>
                <StateIcon size={17} className={`af-pr-list__icon af-pr-list__tone--${status}`} role="img" aria-label={t(`pulls:state.${status}`)} />
                <div className="af-pr-list__content">
                  <h3>{pr.changeset.title} {prData.draft && <span className="af-pr-list__draft">{t("pulls:detail.draft")}</span>}</h3>
                  <p className="af-pr-list__meta">
                    #{pr.changeset.id} · {authors.find(person => person.value === pr.changeset.created_by)?.label ?? pr.changeset.created_by} · {prData.source_branch} → {prData.base_branch} · {checks}
                  </p>
                </div>
                <div className="af-pr-list__statuses">
                  {pr.checks && <ChecksBadge summary={pr.checks}/>}
                  <span className={`af-pr-list__state af-pr-list__tone--${status}`}>{t(`pulls:state.${status}`)}</span>
                  <span className="af-pr-list__comments" aria-label={t("pulls:list.comments", { count: commentCount })}>
                    <MessageSquare size={14} aria-hidden="true" /><CounterLabel aria-hidden="true">{commentCount}</CounterLabel>
                  </span>
                </div>
              </Link>
            </li>;
          })}
        </ul>
      )}
    </BorderBox>
    {!loading && !error && total > pageSize && <div className="af-pr-list__pagination">
      <Button disabled={offset === 0} onClick={() => changePage(Math.max(0, offset - pageSize))}>{t("pulls:list.previous")}</Button>
      <Button disabled={offset + pageSize >= total} onClick={() => changePage(offset + pageSize)}>{t("pulls:list.next")}</Button>
    </div>}
  </section>;
}
