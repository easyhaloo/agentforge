import { useEffect, useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button, SearchInput } from "./index";
import { ActionMenu } from "./primer";
import { DiffFileTree, type DiffFileTreeItem, type DiffFileStatus } from "./DiffFileTree";
import { Octicon } from "./Octicon";

export type DiffViewMode = "unified" | "split";
type ExplorerFile = DiffFileTreeItem & { previousPath?: string };

export function DiffExplorer<T extends ExplorerFile>({ files, countMatches, onSelectFile, renderFile }: {
  files: T[];
  countMatches: (file: T, query: string) => number;
  onSelectFile: (path: string) => void;
  renderFile: (file: T, mode: DiffViewMode, query: string) => ReactNode;
}) {
  const { t } = useTranslation("repositories");
  const treeId = useId();
  const [fileFilter, setFileFilter] = useState("");
  const [status, setStatus] = useState<"all" | DiffFileStatus>("all");
  const [codeSearch, setCodeSearch] = useState("");
  const [narrow, setNarrow] = useState(() => globalThis.window?.matchMedia?.("(max-width: 760px)").matches ?? false);
  const [treeOverride, setTreeOverride] = useState<boolean>();
  const [selectedPath, setSelectedPath] = useState<string>();
  const [layout, setLayout] = useState<DiffViewMode>("unified");
  const [wrap, setWrap] = useState(false);
  useEffect(() => {
    const media = window.matchMedia?.("(max-width: 760px)");
    const update = () => setNarrow(media?.matches ?? false);
    media?.addEventListener("change", update);
    return () => media?.removeEventListener("change", update);
  }, []);
  const treeOpen = treeOverride ?? !narrow;
  const query = codeSearch.trim().toLowerCase();
  const pathQuery = fileFilter.trim().toLowerCase();
  const visibleFiles = files.filter(file => (status === "all" || file.status === status)
    && (file.path.toLowerCase().includes(pathQuery) || file.previousPath?.toLowerCase().includes(pathQuery)));
  let matchCount = 0;
  const matchingFiles = query ? visibleFiles.filter(file => {
    const count = countMatches(file, query);
    matchCount += count;
    return count > 0;
  }) : visibleFiles;
  const treeLabel = t(treeOpen ? "diff.hideTree" : "diff.showTree");
  const statuses = ["all", "added", "modified", "deleted", "renamed"] as const;
  const modes = ["unified", "split"] as const;

  return <div className="af-diff-explorer" data-tree-open={treeOpen}>
    <div className="af-diff-explorer__tools">
      <Button size="small" className="af-diff-icon" aria-label={treeLabel} title={treeLabel} aria-expanded={treeOpen}
        aria-controls={treeId} onClick={() => setTreeOverride(!treeOpen)}><Octicon name={treeOpen ? "sidebar-collapse" : "sidebar-expand"}/></Button>
      <SearchInput className="af-diff-explorer__search" value={codeSearch} onChange={setCodeSearch}
        placeholder={t("diff.searchCode")} ariaLabel={t("diff.searchCode")}/>
      {query && <span className="af-diff-explorer__count" role="status">{t("diff.matches", { count: matchCount })}</span>}
      <ActionMenu ariaLabel={t("diff.settings")} trigger={<><Octicon name="gear"/><Octicon name="chevron-down"/></>} triggerSize="small" items={[
        ...modes.map(mode => ({ id: mode, label: t(`diff.${mode}`), checkable: "radio" as const, checked: layout === mode, icon: layout === mode ? <Octicon name="check"/> : undefined, onSelect: () => setLayout(mode) })),
        { id: "wrap", label: t("diff.wrapLines"), checkable: "checkbox", checked: wrap, icon: wrap ? <Octicon name="check"/> : undefined, onSelect: () => setWrap(!wrap) },
      ]}/>
    </div>
    <aside id={treeId} className="af-diff-explorer__index" hidden={!treeOpen}>
      <div className="af-diff-explorer__index-content">
      <div className="af-diff-explorer__filter">
        <SearchInput value={fileFilter} onChange={setFileFilter} placeholder={t("diff.filterFiles")} ariaLabel={t("diff.filterFiles")}/>
        <ActionMenu ariaLabel={t("diff.filterOptions")} trigger={<Octicon name="filter"/>} triggerSize="small" items={statuses.map(value => ({
          id: value, label: t(`diff.status.${value}`), checkable: "radio", checked: status === value, icon: status === value ? <Octicon name="check"/> : undefined, onSelect: () => setStatus(value),
        }))}/>
      </div>
      {matchingFiles.length > 0 && <DiffFileTree files={matchingFiles} selectedPath={selectedPath} onSelect={path => {
        setSelectedPath(path);
        onSelectFile(path);
      }}/>}
      </div>
    </aside>
    <div className={`repository-diff repository-diff--${layout}${wrap ? " af-diff-explorer--wrap" : ""}`}>
      {matchingFiles.length ? matchingFiles.map(file => renderFile(file, layout, query)) : <p className="af-diff-explorer__empty">{t("diff.noFiles")}</p>}
    </div>
  </div>;
}
