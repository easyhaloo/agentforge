import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { DataTable } from "../../../shared/ui";
import type { ChangesetStatus, RepositoryMetadata, StoredChangeset } from "../../../shared/api/identity";
import { formatDateTime, useDateFormatting } from "../../../shared/i18n/format";
import { changesetStatusClass, changesetStatusLabel } from "../changeset-status";

export type ChangesetRow = {
  id: string;
  title: string;
  repository: string;
  status: ChangesetStatus;
  kind: "pr" | "changeset";
  source?: string;
  base?: string;
  revision: string;
  updated: string;
  version: string;
};

/** One row per changeset the server sent: the browser never filters the list itself. */
export function changesetRows(items: StoredChangeset[], formatUpdated = formatDateTime, repositories: RepositoryMetadata[] = []): ChangesetRow[] {
  const defaultBranches = new Map(repositories.map(repo => [repo.slug, repo.default_branch]));
  return items.map(({ changeset, status, updated_at, version }) => ({
    id: changeset.id,
    title: changeset.title,
    repository: changeset.repository,
    status,
    kind: changeset.pull_request ? "pr" : "changeset",
    source: changeset.pull_request?.source_branch || changeset.source_branch || changeset.revisions.at(-1)?.ref,
    base: changeset.pull_request?.base_branch || defaultBranches.get(changeset.repository),
    revision: changeset.revisions.slice(-1)[0]?.commit_sha?.slice(0, 12) || "—",
    updated: formatUpdated(updated_at),
    version: `v${version}`,
  }));
}

type Props = {
  items: StoredChangeset[];
  emptyText: string;
  repositories?: RepositoryMetadata[];
  pathFor: (row: ChangesetRow) => string;
  onOpen: (row: ChangesetRow) => void;
};

/** The changeset list: the rows the server sent for the current filters, for either display density. */
export function ChangesetTable({ items, emptyText, repositories, pathFor, onOpen }: Props) {
  const { t } = useTranslation();
  const { formatDateTime: formatUpdated } = useDateFormatting();
  const rows = changesetRows(items, formatUpdated, repositories);
  return <DataTable<ChangesetRow>
    className="changesets-table"
    columns={[
      { key: "title", title: t("changesets:columns.changeset"), render: (_value, row) => <div><b><Link to={pathFor(row)}>{row.title}</Link></b><div className="changesets-table__meta"><small className="mono">{row.id}</small><span className="status muted">{t(`changesets:kind.${row.kind}`)}</span></div></div> },
      { key: "repository", title: t("changesets:columns.repository"), render: (_value, row) => <div><span>{row.repository}</span>
        {(row.source || row.base) && <small>{t("changesets:list.branches", { source: row.source ?? "—", base: row.base ?? "—" })}</small>}
      </div> },
      { key: "status", title: t("changesets:columns.status"), render: (_value, row) => <span className={changesetStatusClass(row.status)}>{changesetStatusLabel(row.status, t)}</span> },
      { key: "revision", title: t("changesets:columns.revision") },
      { key: "updated", title: t("changesets:columns.updated") },
      { key: "version", title: t("changesets:columns.version") },
    ]}
    data={rows} rowKey="id" showColumnVisibility={false} emptyText={emptyText}
    sortMode="server" filterMode="server"
    onRowClick={onOpen}
  />;
}
