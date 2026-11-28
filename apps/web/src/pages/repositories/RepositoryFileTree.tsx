import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Link } from "react-router-dom";
import { PanelLeft, Search } from "lucide-react";
import { useTranslation } from "react-i18next";
import { translateError } from "../../shared/api/errors";
import { repositoryPreviewAPI, type RepositoryPreviewEntry } from "../../shared/api/identity";
import { Button, Octicon, Popover, SearchInput } from "../../shared/ui";
import "./RepositoryFileTree.css";

type FileNavigation =
  | { fileHref: (path: string) => string; onSelectFile?: never }
  | { fileHref?: never; onSelectFile: (path: string, size?: number) => void };

type TreeProps = FileNavigation & {
  organizationID: string;
  repository: string;
  refName: string;
  selectedFile?: string;
};

export function RepositoryFileTree({ referencePicker, referenceDetails, workspaceHref, ...tree }: TreeProps & {
  referencePicker?: ReactNode;
  referenceDetails?: ReactNode;
  workspaceHref?: string;
}) {
  const { t } = useTranslation("repositories");
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const panelID = useId();
  const searchRef = useRef<HTMLDivElement>(null);
  const goToFile = t("common:components.goToFile");

  const focusSearch = () => {
    const input = searchRef.current?.querySelector("input");
    // Open the responsive panel before moving focus to its input.
    if (input && !input.getClientRects().length) flushSync(() => setOpen(true));
    input?.focus();
  };

  return <aside className="repo-file-nav">
    <Button className="repo-file-nav-toggle" variant="secondary" size="small" aria-expanded={open} aria-controls={panelID} onClick={() => setOpen(!open)}>
      <PanelLeft size={16} aria-hidden="true"/>{t("browser.files")}
    </Button>
    <div id={panelID} className="repo-file-nav-panel" data-open={open}>
      <h2>{t("browser.files")}</h2>
      <div className="repo-file-nav-toolbar">
        <div className="repo-file-nav-reference">{referencePicker}</div>
        <div className="repo-file-nav-actions">
          {workspaceHref && <Popover ariaLabel={t("preview.create")} triggerClassName="af-button repo-file-nav-action"
            trigger={<><Octicon name="plus"/><span className="repo-file-nav-action-label">{t("preview.create")}</span></>}>
            {dismiss => <Link className="af-button af-button--ghost af-action-row repo-file-nav-workspace" to={workspaceHref} onClick={dismiss}>
              {t("workspace.create")}
            </Link>}
          </Popover>}
          <Button className="repo-file-nav-action" variant="secondary" size="small" aria-label={goToFile} onClick={focusSearch}>
            <Search size={16} aria-hidden="true"/>
          </Button>
        </div>
      </div>
      <div className="repo-file-nav-search" ref={searchRef}>
        <SearchInput placeholder={goToFile} ariaLabel={goToFile} value={query} onChange={setQuery} debounceMs={0}
          shortcut={{ key: "T", placement: "trailing", globalListen: true, onShortcut: focusSearch }}/>
      </div>
      {referenceDetails}
      <nav aria-label={t("preview.fileTree")}>
        <TreeDirectory {...tree} path="" depth={0} expanded query={query.trim()}/>
      </nav>
    </div>
  </aside>;
}

function TreeDirectory({ path, depth, expanded, query, ...tree }: TreeProps & {
  path: string; depth: number; expanded: boolean; query: string;
}) {
  const { t } = useTranslation("repositories");
  const { organizationID, repository, refName } = tree;
  const [entries, setEntries] = useState<RepositoryPreviewEntry[]>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!expanded || entries) return;
    let active = true;
    void repositoryPreviewAPI.tree(organizationID, repository, path, refName)
      .then(result => {
        if (!active) return;
        setError("");
        setEntries(result.items ?? []);
      })
      .catch(cause => {
        if (active) setError(translateError(cause, t, "repositories:feedback.treeFailed"));
      });
    return () => { active = false; };
  }, [expanded, entries, organizationID, repository, path, refName, t, attempt]);

  if (!expanded && !entries?.length) return null;
  if (error) return <div className="repo-file-nav-status">
    <p role="alert">{error}</p>
    <Button variant="secondary" size="small" onClick={() => { setError(""); setAttempt(value => value + 1); }}>{t("common:actions.retry")}</Button>
  </div>;
  if (!entries) return <p className="repo-file-nav-status" role="status">{t("preview.loadingTree")}</p>;
  if (!entries.length) return <p className="repo-file-nav-status" role="status">{t("preview.emptyDirectory")}</p>;

  const searchTerm = query.toLowerCase();
  // ponytail: filter loaded rows; repo-wide lookup would need a recursive tree or search endpoint.
  const sortedEntries = entries.filter(entry => entry.kind === "tree" || entry.name.toLowerCase().includes(searchTerm))
    .sort((left, right) => Number(right.kind === "tree") - Number(left.kind === "tree") || left.name.localeCompare(right.name));
  if (expanded && !sortedEntries.length) return <p className="repo-file-nav-status" role="status">{t("preview.noMatch", { query })}</p>;
  return <ul hidden={!expanded} style={{ "--file-tree-indent": `${depth * 8}px` } as CSSProperties}>
    {sortedEntries.map(entry => <FileTreeItem key={entry.path} entry={entry} depth={depth} query={query} {...tree}/>)}
  </ul>;
}

function FileTreeItem({ entry, depth, query, ...tree }: TreeProps & {
  entry: RepositoryPreviewEntry; depth: number; query: string;
}) {
  const [expanded, setExpanded] = useState<boolean>();
  const isOpen = expanded ?? Boolean(tree.selectedFile?.startsWith(`${entry.path}/`));
  const current = tree.selectedFile === entry.path ? "true" : undefined;
  const fileLabel = <><Octicon name="file"/><span>{entry.name}</span></>;
  if (entry.kind === "tree") return <li>
    <Button variant="ghost" className="af-action-row file-tree-item folder" aria-expanded={isOpen} onClick={() => setExpanded(!isOpen)}>
      <Octicon name={isOpen ? "chevron-down" : "chevron-right"}/>
      <Octicon name={isOpen ? "file-directory-open-fill" : "file-directory-fill"}/>
      <span>{entry.name}</span>
    </Button>
    <TreeDirectory {...tree} path={entry.path} depth={depth + 1} expanded={isOpen} query={query}/>
  </li>;
  if (entry.kind !== "file") return <li><span className="file-tree-item" aria-disabled="true">{fileLabel}</span></li>;
  return <li>{tree.fileHref
    ? <Link className="file-tree-item" to={tree.fileHref(entry.path)} aria-current={current}>{fileLabel}</Link>
    : <Button variant="ghost" className="af-action-row file-tree-item" onClick={() => tree.onSelectFile(entry.path, entry.size)} aria-current={current}>{fileLabel}</Button>}
  </li>;
}
