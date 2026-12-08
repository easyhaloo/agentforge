import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { changesetAPI, changesetKinds, changesetStatuses, type OrganizationSummary, type StoredChangeset } from "../../shared/api/identity";
import { translateError } from "../../shared/api/errors";
import { changesetNewPath, changesetPath, organizationHandle, pullRequestPath } from "../../shared/routing";
import { Alert, BorderBox, DisplayDensityToggle, FilterMenu, ListFilterHeader, Label, Octicon, Pagination, QualifierSearchBar, type DisplayDensity } from "../../shared/ui";
import { ChangesetTable, type ChangesetRow } from "./ui/ChangesetTable";
import { changesetQueryFilters, listAliases, listQualifierKeys, readChangesetFilters } from "./changeset-filters";
import { useListSearch } from "../../shared/routing/list-search";
import { useChangesetPeople, useChangesetSortOptions } from "../../features/changesets/list-filters";
import { createRestriction, useChangesetRepositories } from "./changeset-creation";

type Props = { organization: OrganizationSummary };

/** The changeset list: a collection view whose filters live in the URL, so a list is linkable. */
export function ChangesetsPage({ organization }: Props) {
  const { t } = useTranslation();
  const search = useListSearch(listAliases);
  const navigate = useNavigate();
  const { org } = useParams();
  const handle = org || organizationHandle(organization);
  const { limit, offset } = readChangesetFilters(search.params);
  const { kind, q, repository: repositoryFilter, status, reviewer, author, sort } = changesetQueryFilters(search.query);
  const draft = changesetQueryFilters(search.draft);
  const people = useChangesetPeople(organization.id);
  const sortOptions = useChangesetSortOptions();
  const [density, setDensity] = useState<DisplayDensity>("default");
  const [items, setItems] = useState<StoredChangeset[]>([]);
  const [total, setTotal] = useState(0);
  const { repositories, repositoryError } = useChangesetRepositories(organization.id);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const pathFor = (row: ChangesetRow) => row.kind === "pr"
    ? pullRequestPath(handle, row.repository, row.id)
    : changesetPath(handle, row.id);
  const filtered = Boolean(kind || q || repositoryFilter || status || reviewer || author);
  const page = Math.floor(offset / limit) + 1;

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    void changesetAPI.list(organization.id, {
      kind, q, repository: repositoryFilter, status, reviewer, author, sort, limit, offset,
    }, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setItems(result.items);
      setTotal(result.total);
    }).catch(cause => {
      if (!controller.signal.aborted) setError(translateError(cause, t, "changesets:errors.listFailed"));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [organization.id, kind, q, repositoryFilter, status, reviewer, author, sort, limit, offset, t]);

  return <section className="changesets-page">
    <div className="changesets-summary card">
      <div className="changesets-summary__icon"><Octicon name="git-commit" size={20}/></div>
      <div><b>{t("changesets:page.summary", { count: total })}</b><p>{t("changesets:page.description")}</p></div>
      <Label>{t(`organization:roles.${organization.role}`)}</Label>
    </div>
    {repositoryError && <Alert status="error">{repositoryError}</Alert>}
    {error && <Alert status="error">{error}</Alert>}
    {repositories?.length === 0 && !loading && <div className="org-admin-empty card"><Octicon name="git-branch" size={22}/><h2>{t("changesets:empty.noRepositories")}</h2><p>{t("changesets:empty.noRepositoriesDescription")}</p></div>}
    <div className="changesets-list" data-density={density}>
      <div className="changesets-list__head">
        <div><h3>{t("changesets:list.title")}</h3><p>{t("changesets:list.description", { organizationName: organization.name })}</p></div>
        <QualifierSearchBar value={search.draft} onChange={search.setDraft} onSearch={search.submit}
          placeholder={t("changesets:list.searchPlaceholder")} allowedQualifiers={listQualifierKeys}
          presets={[{ label: t("changesets:list.myPendingReviews"), query: "reviewer:me status:in_review" }]}
          trailingAction={!createRestriction(organization) && Boolean(repositories?.length) && (
            <Link className="af-button af-button--primary af-button--middle" to={changesetNewPath(handle)}>
              <Octicon name="plus" size={16} /> {t("changesets:create.title")}
            </Link>
          )} />
      </div>
      <BorderBox aria-busy={loading}>
        <ListFilterHeader states={[]} filters={<>
          <FilterMenu label={t("changesets:list.typeFilter")} title={t("changesets:list.filterByKind")}
            options={changesetKinds.filter(value => value !== "all").map(value => ({ value, label: t(`changesets:kind.${value}`) }))}
            value={draft.kind ?? ""} clearLabel={t("common:listSearch.clear")} onChange={value => search.select("kind", value || null)} />
          <FilterMenu label={t("changesets:list.statusFilter")} title={t("changesets:list.filterByStatus")}
            options={changesetStatuses.map(value => ({ value, label: t(`changesets:status.${value}`) }))}
            value={draft.status ?? ""} clearLabel={t("common:listSearch.clear")} onChange={value => search.select("status", value || null)} />
          <FilterMenu label={t("changesets:list.repositoryFilter")} title={t("changesets:list.filterByRepository")} searchable
            options={(repositories ?? []).map(item => ({ value: item.slug, label: item.slug }))}
            value={draft.repository ?? ""} clearLabel={t("common:listSearch.clear")} onChange={value => search.select("repo", value || null)} />
          <FilterMenu label={t("changesets:list.reviewerFilter")} searchable
            options={[{ value: "me", label: t("common:listSearch.me") }, ...people]}
            value={draft.reviewer ?? ""} clearLabel={t("common:listSearch.clear")} onChange={value => search.select("reviewer", value || null)} />
          </>} sort={<FilterMenu label={t("common:listSearch.sort")} options={sortOptions}
            value={draft.sort ?? "updated-desc"} onChange={value => search.select("sort", value === "updated-desc" ? null : value)} />}
            trailing={<DisplayDensityToggle value={density} onChange={setDensity} />} />
      {loading ? <div className="org-loading">{t("changesets:page.loadingMessage")}</div> : <ChangesetTable
        items={items}
        emptyText={filtered ? t("changesets:list.emptyFiltered") : t("changesets:list.emptyDefault")}
        pathFor={pathFor}
        repositories={repositories}
        onOpen={row => navigate(pathFor(row))}
      />}
      <div className="changesets-list__foot"><span>{t("changesets:list.footer", { count: items.length, total })}</span><span><Octicon name="info" size={12}/> {t("changesets:list.dataSource")}</span></div>
      </BorderBox>
      {!error && <Pagination page={page} pageSize={limit} total={total}
        onPageChange={nextPage => search.setOffset((nextPage - 1) * limit)} />}
    </div>
  </section>;
}
