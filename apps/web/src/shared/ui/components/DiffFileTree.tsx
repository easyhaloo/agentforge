import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { FileMinus, FilePenLine, FilePlus, FileSymlink } from "lucide-react";

import { Octicon } from "./Octicon";

const statusIcons = { added: FilePlus, deleted: FileMinus, modified: FilePenLine, renamed: FileSymlink };

export type DiffFileStatus = keyof typeof statusIcons;
export type DiffFileTreeItem = { path: string; status: DiffFileStatus; id?: string };

type FileEntry = { file: DiffFileTreeItem; path: string; name: string };
type Directory = { directories: Map<string, Directory>; files: FileEntry[] };
type TreeSelection = { selectedPath?: string; onSelect: (path: string) => void; statusLabels?: Record<DiffFileStatus, string> };

function createDirectory(): Directory {
  return { directories: new Map(), files: [] };
}

function buildTree(files: DiffFileTreeItem[]): Directory {
  const root = createDirectory();
  files.forEach(file => {
    const { path } = file;
    const segments = path.split("/");
    const name = segments.pop() ?? path;
    let directory = root;
    for (const segment of segments) {
      let child = directory.directories.get(segment);
      if (!child) {
        child = createDirectory();
        directory.directories.set(segment, child);
      }
      directory = child;
    }
    directory.files.push({ file, path, name });
  });
  return root;
}

function FileTreeDirectory({ directory, selectedPath, onSelect, statusLabels }: TreeSelection & { directory: Directory }) {
  const { t } = useTranslation("repositories");
  return <ul>
    {[...directory.directories].map(([name, child]) => {
      let label = name;
      let subtree = child;
      while (!subtree.files.length && subtree.directories.size === 1) {
        const [[segment, next]] = subtree.directories;
        label += `/${segment}`;
        subtree = next;
      }
      return <li key={`dir:${name}`}>
        <details open>
          <summary title={label}>
            <Octicon name="chevron-right" className="af-diff-file-tree-chevron"/>
            <Octicon name="file-directory-fill" className="af-diff-file-tree-closed"/>
            <Octicon name="file-directory-open-fill" className="af-diff-file-tree-open"/>
            <span className="af-diff-file-tree-name">{label}</span>
          </summary>
          <FileTreeDirectory directory={subtree} selectedPath={selectedPath} onSelect={onSelect} statusLabels={statusLabels}/>
        </details>
      </li>;
    })}
    {directory.files.map(({ file, path, name }) => {
      const Icon = statusIcons[file.status];
      return <li key={`file:${path}`}>
        <a href={`#${encodeURIComponent(file.id ?? path)}`} title={path} aria-current={selectedPath === path ? "location" : undefined}
          onClick={event => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            onSelect(path);
          }}>
          <Icon size={16} className={`af-diff-file-status--${file.status}`} role="img" aria-label={statusLabels?.[file.status] ?? t(`diff.status.${file.status}`)}/>
          <span className="af-diff-file-tree-name">{name}</span>
        </a>
      </li>;
    })}
  </ul>;
}

export function DiffFileTree({ files, ariaLabel, ...selection }: TreeSelection & { files: DiffFileTreeItem[]; ariaLabel?: string }) {
  const { t } = useTranslation("repositories");
  const root = useMemo(() => buildTree(files), [files]);
  return <nav className="af-diff-file-tree" aria-label={ariaLabel ?? t("diff.fileTree")}>
    <FileTreeDirectory directory={root} {...selection}/>
  </nav>;
}
