import { useEffect, useMemo, useState, type CSSProperties, Fragment, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { DiffExplorer, FileDiffCard, FileDiffHunk, FileDiffLine, Octicon, type DiffViewMode } from "../../shared/ui";
import { detectCodeLanguage } from "../../shared/code/languages";
import { highlightRepositorySource, type RepositorySyntaxResult } from "./repositorySyntax";
import { expandDiffContext, parseRepositoryDiff, type RepositoryDiffFile, type RepositoryDiffHunk, type RepositoryDiffLine } from "./repositoryDiff";

const MAX_DIFF_HIGHLIGHT_BYTES = 256 * 1024;
const MAX_DIFF_HIGHLIGHT_LINES = 10_000;

function decodeQuotedPath(path: string): string {
  const escapes: Record<string, string> = { a: "\x07", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t", v: "\v", '"': '"', "\\": "\\" };
  return path.replace(/(?:\\[0-7]{3})+|\\[abfnrtv"\\]/g, escaped => {
    if (escaped.length === 2) return escapes[escaped[1]];
    return new TextDecoder().decode(Uint8Array.from(escaped.slice(1).split("\\"), octal => parseInt(octal, 8)));
  });
}

const unquotePath = (path: string) => path.startsWith('"') && path.endsWith('"') ? decodeQuotedPath(path.slice(1, -1)) : path;

export function getDiffFilePath(file: RepositoryDiffFile): string {
  if (file.renameTo) return unquotePath(file.renameTo);
  const header = file.header;
  const match = /^diff --git "(?:[^"\\]|\\.)*" "b\/((?:[^"\\]|\\.)*)"$/.exec(header);
  if (match) return decodeQuotedPath(match[1]);
  const repeated = header.slice("diff --git a/".length).slice(0, (header.length - "diff --git a/ b/".length) / 2);
  if (header === `diff --git a/${repeated} b/${repeated}`) return repeated;
  return /^diff --git a\/.+ b\/(.+)$/.exec(header)?.[1] ?? header;
}

export const getDiffFileId = (path: string) => `pull-file-${encodeURIComponent(path)}`;

function tokenStyle(token: RepositorySyntaxResult["tokens"][number][number]): CSSProperties {
  const style: CSSProperties = {};
  style.color = token.htmlStyle?.color
    ? `color-mix(in srgb, ${token.htmlStyle.color} 65%, var(--af-color-text))`
    : token.color;
  if (token.fontStyle !== undefined) {
    if (token.fontStyle & 1) style.fontStyle = "italic";
    if (token.fontStyle & 2) style.fontWeight = 700;
  }
  return style;
}

function renderTokens(tokens: RepositorySyntaxResult["tokens"][number] | undefined, fallback: string) {
  if (!tokens?.length) return fallback;
  return tokens.map((token, index) => token.htmlStyle?.color || token.color || token.fontStyle
    ? <span key={index} className="repository-code__shiki-token" style={tokenStyle(token)}>{token.content}</span>
    : <span key={index}>{token.content}</span>);
}

type DiffLineControl = (path: string, side: "left" | "right", line: number) => ReactNode;
type DiffInteractions = { lineControl?: DiffLineControl; lineDiscussion?: DiffLineControl };
type DiffBrowserActions = {
  viewFileHref: (path: string) => string;
  loadSource: (path: string) => Promise<string>;
  copyText: (text: string, message: string) => Promise<void>;
};
const diffMarker = (line: RepositoryDiffLine) => line.kind === "add" ? "+" : line.kind === "remove" ? "-" : line.kind === "context" ? " " : "";
const matchesLine = (line: RepositoryDiffLine, query: string) => line.kind !== "meta" && line.text.toLowerCase().includes(query);
type DiffCell = { line: RepositoryDiffLine; tokens?: RepositorySyntaxResult["tokens"][number]; note?: string };
type SplitRow = { left?: DiffCell; right?: DiffCell; meta?: DiffCell };

function splitRows(cells: DiffCell[]): SplitRow[] {
  const rows: SplitRow[] = [];
  let left: DiffCell[] = [];
  let right: DiffCell[] = [];
  let lastChange: DiffCell | undefined;
  function flush() {
    for (let i = 0; i < Math.max(left.length, right.length); i++) rows.push({ left: left[i], right: right[i] });
    left = [];
    right = [];
    lastChange = undefined;
  }
  for (const cell of cells) {
    if (cell.line.kind === "remove" || cell.line.kind === "add") {
      lastChange = { ...cell };
      (cell.line.kind === "remove" ? left : right).push(lastChange);
    } else if (lastChange && cell.line.text === "\\ No newline at end of file" && cell.line.kind === "meta") {
      lastChange.note = cell.line.text;
    } else {
      flush();
      rows.push(cell.line.kind === "context" ? { left: cell, right: cell } : { meta: cell });
    }
  }
  flush();
  return rows;
}

function RepositoryDiffFileView({ file, id, collapsed, locked, onToggleFile, viewMode, browser, expandedHunks, onExpandHunks, query = "", ...interactions }: DiffInteractions & {
  file: RepositoryDiffFile; id?: string; collapsed: boolean; locked: boolean; onToggleFile?: (path: string) => void; viewMode: DiffViewMode;
  browser?: DiffBrowserActions; query?: string; expandedHunks?: RepositoryDiffHunk[];
  onExpandHunks?: (hunks: RepositoryDiffHunk[]) => void;
}) {
  const { t } = useTranslation("repositories");
  const path = getDiffFilePath(file);
  const oldPath = file.renameFrom && unquotePath(file.renameFrom);
  const heading = oldPath && oldPath !== path ? `${oldPath} → ${path}` : path;
  const [expanding, setExpanding] = useState(false);
  const [expandError, setExpandError] = useState(false);
  const displayedHunks = expandedHunks ?? file.hunks;
  const canExpand = browser && file.status !== "deleted" && file.status !== "added";
  const expand = canExpand && onExpandHunks && !expandedHunks && !query ? async () => {
    setExpanding(true);
    setExpandError(false);
    try {
      const source = await browser.loadSource(path);
      onExpandHunks(expandDiffContext(file, source));
    } catch {
      setExpandError(true);
    } finally {
      setExpanding(false);
    }
  } : undefined;
  const language = detectCodeLanguage(path);
  const [tokensByHunk, setTokensByHunk] = useState<Record<number, RepositorySyntaxResult["tokens"]>>({});
  const [highlightStatus, setHighlightStatus] = useState<"pending" | "shiki" | "plain-text">(language ? "pending" : "plain-text");

  useEffect(() => {
    let current = true;
    setTokensByHunk({});
    if (!language) { setHighlightStatus("plain-text"); return () => { current = false; }; }

    const hunkSources = displayedHunks.map(hunk => hunk.lines.filter(line => line.kind !== "meta").map(line => line.text));
    const totalLines = hunkSources.reduce((count, lines) => count + lines.length, 0);
    const totalBytes = hunkSources.reduce((count, lines) => count + new TextEncoder().encode(lines.join("\n")).byteLength, 0);
    if (totalLines > MAX_DIFF_HIGHLIGHT_LINES || totalBytes > MAX_DIFF_HIGHLIGHT_BYTES) {
      setHighlightStatus("plain-text");
      return () => { current = false; };
    }
    setHighlightStatus("pending");

    void Promise.all(hunkSources.map(lines => lines.length
      ? highlightRepositorySource(lines.join("\n"), language.shiki, true)
      : Promise.resolve(null)))
      .then(results => {
        if (!current) return;
        const next: Record<number, RepositorySyntaxResult["tokens"]> = {};
        results.forEach((result, index) => { if (result) next[index] = result.tokens; });
        setTokensByHunk(next);
        setHighlightStatus("shiki");
      })
      .catch(() => { if (current) { setTokensByHunk({}); setHighlightStatus("plain-text"); } });

    return () => { current = false; };
  }, [displayedHunks, language]);

  const hunks = displayedHunks.map((hunk, index) => !query || hunk.lines.some(line => matchesLine(line, query))
    ? <RepositoryDiffHunkView key={index} hunk={hunk} tokens={tokensByHunk[index]} path={path} viewMode={viewMode}
      query={query} separateGutters={Boolean(browser)} onExpand={!index && expand ? () => void expand() : undefined} expanding={expanding} expandLabel={t("diff.expandContext", { path })} {...interactions}/>
    : null);
  if (browser) {
    return <FileDiffCard id={id} path={path} heading={heading}
      highlightEngine={highlightStatus} collapsed={collapsed} onToggle={() => onToggleFile?.(path)}
      onCopyPath={() => void browser.copyText(path, t("diff.pathCopied"))}
      modeChange={file.oldMode && file.newMode ? `${file.oldMode} → ${file.newMode}` : undefined}
      expand={canExpand ? { onClick: expand, busy: expanding, error: expandError } : undefined}
      additions={file.additions} deletions={file.deletions} actions={[
        { id: "view", label: t("diff.viewFile"), icon: <Octicon name="eye"/>, to: browser.viewFileHref(path), disabled: file.status === "deleted" },
        { id: "ask", label: t("diff.ask"), icon: <Octicon name="question"/>, onSelect: () => {
          const patch = file.hunks.flatMap(hunk => [hunk.header, ...hunk.lines.map(line => diffMarker(line) + line.text)]).join("\n");
          void browser.copyText(`${t("diff.askPrompt", { path })}\n\n${file.header}\n${patch}`, t("diff.askCopied"));
        } },
      ]}>{hunks}</FileDiffCard>;
  }
  return <section id={id} className="repository-diff__file" data-highlight-engine={highlightStatus}>
    {id ? <details open={!collapsed}><summary aria-disabled={locked || undefined} onClick={onToggleFile && (event => {
      event.preventDefault();
      if (!locked) onToggleFile(path);
    })}>{heading}</summary>{hunks}</details> : <>
      <h4>{heading}</h4>{hunks}
    </>}
  </section>;
}

function RepositoryDiffHunkView({ hunk, tokens, path, viewMode, lineControl, lineDiscussion, query, separateGutters, onExpand, expanding, expandLabel }: DiffInteractions & {
  hunk: RepositoryDiffHunk; tokens?: RepositorySyntaxResult["tokens"]; path: string; viewMode: DiffViewMode;
  query: string; separateGutters: boolean; onExpand?: () => void; expanding: boolean; expandLabel: string;
}) {
  let tokenLine = 0;
  const cells = hunk.lines.map(line => ({ line, tokens: line.kind === "meta" ? undefined : tokens?.[tokenLine++] }));
  const lineNumber = (side: "left" | "right", number?: number) =>
    number === undefined ? "" : lineControl?.(path, side, number) ?? number;
  const discussion = (side: "left" | "right", number?: number) =>
    number === undefined ? null : lineDiscussion?.(path, side, number);
  const isMatch = (cell?: DiffCell) => !!cell && !!query && matchesLine(cell.line, query);
  const code = ({ line, tokens, note }: DiffCell) => <>
    {query && matchesLine(line, query) ? <mark>{renderTokens(tokens, line.text)}</mark> : renderTokens(tokens, line.text)}
    {note && <span className="repository-diff__note">{note}</span>}
  </>;
  const diffLine = (cell: DiffCell, side?: "left" | "right") => {
    const { line } = cell;
    const oldNumber = side === "right" ? undefined : lineNumber("left", line.oldLine);
    const newNumber = side === "left" ? undefined : lineNumber("right", line.newLine);
    return separateGutters ? <FileDiffLine kind={line.kind} side={side} oldNumber={oldNumber} newNumber={newNumber}
      marker={diffMarker(line)}>{code(cell)}</FileDiffLine>
      : <div className={`repository-diff__line repository-diff__line--${line.kind}`} data-side={side}>
        {side !== "right" && <span>{oldNumber}</span>}{side !== "left" && <span>{newNumber}</span>}
        <code>{diffMarker(line)}{code(cell)}</code>
      </div>;
  };
  const splitCell = (side: "left" | "right", cell?: DiffCell) => cell ? diffLine(cell, side)
    : <div className="repository-diff__split-empty" data-side={side} aria-hidden="true"/>;
  return <div>
    {hunk.header && (separateGutters
      ? <FileDiffHunk header={hunk.header} onExpand={onExpand} expanding={expanding} expandLabel={expandLabel}/>
      : <div className="repository-diff__hunk">{hunk.header}</div>)}
    {viewMode === "split" ? splitRows(cells).filter(({ left, right }) => !query || isMatch(left) || isMatch(right)).map(({ left, right, meta }, index) => meta
      ? <div key={index} className="repository-diff__split-meta"><code>{code(meta)}</code></div>
      : <Fragment key={index}>
        <div className="repository-diff__split-row">{splitCell("left", left)}{splitCell("right", right)}</div>
        {discussion("left", left?.line.oldLine)}
        {discussion("right", right?.line.newLine)}
      </Fragment>)
      : cells.filter(cell => !query || isMatch(cell)).map((cell, index) => <Fragment key={index}>
        {diffLine(cell)}
        {discussion("left", cell.line.oldLine)}
        {discussion("right", cell.line.newLine)}
      </Fragment>)}
  </div>;
}

export function RepositoryDiffViewer({ patch, files: suppliedFiles, viewMode = "unified", collapsedFiles, lockedFile, onToggleFile, browser, ...interactions }: DiffInteractions & {
  patch?: string; files?: RepositoryDiffFile[]; viewMode?: DiffViewMode;
  collapsedFiles?: ReadonlySet<string>; lockedFile?: string; onToggleFile?: (path: string) => void; browser?: DiffBrowserActions;
}) {
  const { t } = useTranslation("repositories");
  const files = useMemo(() => suppliedFiles ?? parseRepositoryDiff(patch ?? ""), [suppliedFiles, patch]);
  const [expandedHunks, setExpandedHunks] = useState(new Map<RepositoryDiffFile, RepositoryDiffHunk[]>());
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  if (!files.length) return <p className="changeset-hint">{t("compare.noChanges")}</p>;
  const displayedHunks = (file: RepositoryDiffFile) => expandedHunks.get(file) ?? file.hunks;
  const renderFile = (file: RepositoryDiffFile, mode: DiffViewMode, query = "") => {
    const path = getDiffFilePath(file);
    return <RepositoryDiffFileView file={file} key={file.header} browser={browser} query={query} expandedHunks={expandedHunks.get(file)}
      onExpandHunks={hunks => setExpandedHunks(current => new Map(current).set(file, hunks))}
      id={suppliedFiles || browser ? getDiffFileId(path) : undefined} viewMode={mode}
      collapsed={(browser ? collapsed : collapsedFiles)?.has(path) ?? false} locked={lockedFile === path}
      onToggleFile={browser ? toggleFile : onToggleFile} {...interactions}/>;
  };
  if (!browser) return <div className={`repository-diff repository-diff--${viewMode}`}>{files.map(file => renderFile(file, viewMode))}</div>;

  function toggleFile(path: string) {
    setCollapsed(current => {
      const next = new Set(current);
      if (!next.delete(path)) next.add(path);
      return next;
    });
  }
  function selectFile(path: string) {
    if (collapsed.has(path)) toggleFile(path);
    requestAnimationFrame(() => {
      const target = document.getElementById(getDiffFileId(path));
      const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      target?.scrollIntoView?.({ behavior: reduceMotion ? "instant" : "smooth", block: "start" });
      target?.querySelector<HTMLButtonElement>("header button")?.focus({ preventScroll: true });
    });
  }
  return <DiffExplorer files={files.map(file => {
    const path = getDiffFilePath(file);
    return { file, path, status: file.status, id: getDiffFileId(path), previousPath: file.renameFrom };
  })} onSelectFile={selectFile} renderFile={({ file }, mode, query) => renderFile(file, mode, query)}
    countMatches={({ file }, query) => displayedHunks(file).reduce((count, hunk) =>
      count + hunk.lines.filter(line => matchesLine(line, query)).length, 0)}/>;
}
