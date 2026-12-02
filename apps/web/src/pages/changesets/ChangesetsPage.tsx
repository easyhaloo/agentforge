import { useEffect, useState, type FormEvent } from "react";
import { Octicon } from "../../shared/ui/components/Octicon";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { changesetAPI, changesetKinds, changesetStatuses, repositoryAPI, repositoryPreviewAPI, type OrganizationSummary, type RepositoryMetadata, type RepositoryPreviewRefs, type StoredChangeset } from "../../shared/api/identity";
import { translateError } from "../../shared/api/errors";
import { changesetPath, organizationHandle, pullRequestPath } from "../../shared/routing";
import { BorderBox, Button, DisplayDensityToggle, FilterMenu, Input, ListFilterHeader, Pagination, QualifierSearchBar, Select, type DisplayDensity } from "../../shared/ui";
import { ChangesetTable, type ChangesetRow } from "./ui/ChangesetTable";
import { changesetQueryFilters, listAliases, listQualifierKeys, readChangesetFilters } from "./changeset-filters";
import { useListSearch } from "../../shared/routing/list-search";
import { useChangesetPeople, useChangesetSortOptions } from "../../features/changesets/list-filters";

type Props = { organization: OrganizationSummary; onNotify: (message: string) => void };

/** The changeset list: a collection view whose filters live in the URL, so a list is linkable. */
export function ChangesetsPage({ organization, onNotify }: Props) {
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
  const [repositories, setRepositories] = useState<RepositoryMetadata[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [repository, setRepository] = useState("");
  const [branch, setBranch] = useState("");
  const [refResult, setRefResult] = useState<{ repository: string; refs?: RepositoryPreviewRefs }>();
  const currentRefs = refResult?.repository === repository ? refResult : undefined;
  const [title, setTitle] = useState("");
  const [reloadToken, setReloadToken] = useState(0);
  const pathFor = (row: ChangesetRow) => row.kind === "pr"
    ? pullRequestPath(handle, row.repository, row.id)
    : changesetPath(handle, row.id);
  const filtered = Boolean(kind || q || repositoryFilter || status || reviewer || author);
  const page = Math.floor(offset / limit) + 1;

  useEffect(() => {
    const controller = new AbortController();
    void repositoryAPI.list(organization.id, controller.signal).then(({ items }) => {
      if (controller.signal.aborted) return;
      setRepositories(items);
      setRepository(current => items.some(item => item.slug === current) ? current : items[0]?.slug ?? "");
    }, cause => {
      if (!controller.signal.aborted) setError(translateError(cause, t, "changesets:errors.listFailed"));
    });
    return () => controller.abort();
  }, [organization.id, t]);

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
  }, [organization.id, kind, q, repositoryFilter, status, reviewer, author, sort, limit, offset, reloadToken, t]);
  useEffect(() => {
    if (!repository || organization.role === "viewer") return;
    let live = true;
    void repositoryPreviewAPI.refs(organization.id, repository).then(refs => {
      if (live) setRefResult({ repository, refs });
    }, () => {
      if (live) setRefResult({ repository });
    });
    return () => { live = false; };
  }, [organization.id, organization.role, repository]);
  const create = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      await changesetAPI.create(organization.id, repository, title.trim(), branch || undefined);
      setBranch("");
      setTitle("");
      onNotify(t("changesets:create.successMessage"));
      // A new changeset belongs to an unfiltered list, so the list starts again and shows it.
      if (search.query || offset) {
        search.setParams(search.queryParams(""), { replace: true });
      }
      setReloadToken(value => value + 1);
    } catch (cause) { setError(translateError(cause, t, "changesets:create.errorMessage")); }
    finally { setBusy(false); }
  };
  return <section className="changesets-page">
    <div className="changesets-summary card">
      <div className="changesets-summary__icon"><Octicon name="git-commit" size={20}/></div>
      <div><b>{t("changesets:page.summary", { count: total })}</b><p>{t("changesets:page.description")}</p></div>
      <span className="org-role">{organization.role}</span>
    </div>
    {error && <div className="org-error" role="alert">{error}</div>}
    {organization.role !== "viewer" && repositories.length > 0 && <form className="changeset-create card" onSubmit={create}>
      <div className="changeset-create__heading"><div><h3>{t("changesets:create.title")}</h3><p>{t("changesets:create.description")}</p></div><span className="changeset-create__secure">{t("changesets:create.validated")}</span></div>
      <div className="changeset-create__fields">
        <Select label={t("changesets:create.repositoryLabel")} required value={repository} onChange={event => { setRepository(event.target.value); setBranch(""); setRefResult(undefined); }} options={repositories.map(item => ({ value: item.slug, label: `${item.slug} · ${item.default_branch}` }))}/>
        <Select label={t("changesets:create.branchLabel")} value={branch} onChange={event => setBranch(event.target.value)}
          disabled={!currentRefs?.refs}
          options={[{ value: "", label: t("changesets:create.noBranch") }, ...(currentRefs?.refs?.items ?? [])
            .filter(ref => ref.kind === "branch").map(ref => ({ value: ref.name, label: ref.name }))]}/>
        <Input label={t("changesets:create.titleLabel")} required maxLength={200} value={title} onChange={event => setTitle(event.target.value)} placeholder={t("changesets:create.titlePlaceholder")}/>
        <Button className="button primary" type="submit" disabled={busy || !repository}><Octicon name="plus" size={14}/> {t("changesets:create.createButton")}</Button>
      </div>
      {currentRefs && !currentRefs.refs && <p className="changeset-hint" role="status">{t("changesets:create.branchesUnavailable")}</p>}
    </form>}
    {!repositories.length && !loading && <div className="org-admin-empty card"><Octicon name="git-branch" size={22}/><h2>{t("changesets:empty.noRepositories")}</h2><p>{t("changesets:empty.noRepositoriesDescription")}</p></div>}
    <div className="changesets-list" data-density={density}>
      <div className="changesets-list__head">
        <div><h3>{t("changesets:list.title")}</h3><p>{t("changesets:list.description", { organizationName: organization.name })}</p></div>
        <QualifierSearchBar value={search.draft} onChange={search.setDraft} onSearch={search.submit}
          placeholder={t("changesets:list.searchPlaceholder")} allowedQualifiers={listQualifierKeys}
          presets={[{ label: t("changesets:list.myPendingReviews"), query: "reviewer:me status:in_review" }]} />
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
            options={repositories.map(item => ({ value: item.slug, label: item.slug }))}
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
      <div className="changesets-list__foot"><span>{t("changesets:list.footer", { count: items.length, total })}</span><span><Octicon name="alert" size={12}/> {t("changesets:list.dataSource")}</span></div>
      </BorderBox>
      {!error && <Pagination page={page} pageSize={limit} total={total}
        onPageChange={nextPage => search.setOffset((nextPage - 1) * limit)} />}
    </div>
  </section>;
}
