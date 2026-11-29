export type RepositoryDiffLine = {
  kind: "add" | "remove" | "context" | "meta";
  text: string;
  oldLine?: number;
  newLine?: number;
};
export type RepositoryDiffHunk = { header: string; lines: RepositoryDiffLine[] };
export type RepositoryDiffFile = {
  header: string;
  hunks: RepositoryDiffHunk[];
  status: "added" | "modified" | "deleted" | "renamed";
  additions: number;
  deletions: number;
  renameTo?: string;
  renameFrom?: string;
  oldMode?: string;
  newMode?: string;
};

export function parseRepositoryDiff(patch: string): RepositoryDiffFile[] {
  if (!patch) return [];
  const files: RepositoryDiffFile[] = [];
  let file: RepositoryDiffFile | undefined;
  let hunk: RepositoryDiffHunk | undefined;
  let oldLine = 0;
  let newLine = 0;
  const normalized = patch.replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n");
  if (normalized.endsWith("\n")) lines.pop();
  for (const line of lines) {
    const isFileHeader = line.startsWith("diff --git ");
    if (!file || isFileHeader) {
      file = { header: isFileHeader ? line : "Diff", hunks: [], status: "modified", additions: 0, deletions: 0 };
      files.push(file);
      hunk = undefined;
      if (isFileHeader) continue;
    }
    if (line.startsWith("@@")) {
      const match = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
      if (!match) { hunk = undefined; continue; }
      oldLine = Number(match[1]);
      newLine = Number(match[2]);
      hunk = { header: line, lines: [] };
      file.hunks.push(hunk);
      continue;
    }
    // Git file headers and extended metadata precede the first hunk; keep them out of line rows.
    if (!hunk) {
      if (line.startsWith("new file mode ") || line === "--- /dev/null") file.status = "added";
      else if (line.startsWith("deleted file mode ") || line === "+++ /dev/null") file.status = "deleted";
      else if (line.startsWith("old mode ")) file.oldMode = line.slice("old mode ".length);
      else if (line.startsWith("new mode ")) file.newMode = line.slice("new mode ".length);
      else if (line.startsWith("rename from ")) {
        file.status = "renamed";
        file.renameFrom = line.slice("rename from ".length);
      }
      else if (line.startsWith("rename to ")) {
        file.status = "renamed";
        file.renameTo = line.slice("rename to ".length);
      }
      continue;
    }
    if (line === "\\ No newline at end of file") hunk.lines.push({ kind: "meta", text: line });
    else if (line.startsWith("+")) {
      file.additions++;
      hunk.lines.push({ kind: "add", text: line.slice(1), newLine: newLine++ });
    } else if (line.startsWith("-")) {
      file.deletions++;
      hunk.lines.push({ kind: "remove", text: line.slice(1), oldLine: oldLine++ });
    } else if (line.startsWith(" ") || line === "") hunk.lines.push({ kind: "context", text: line.startsWith(" ") ? line.slice(1) : "", oldLine: oldLine++, newLine: newLine++ });
    else hunk.lines.push({ kind: "meta", text: line });
  }
  return files;
}

/** Fill omitted unchanged ranges from the pinned post-image, keeping both line numbers. */
export function expandDiffContext(file: RepositoryDiffFile, source: string): RepositoryDiffHunk[] {
  const sourceLines = source ? source.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n") : [];
  let oldLine = 1;
  let newLine = 1;
  const contextUntil = (end: number): RepositoryDiffLine[] => {
    const lines: RepositoryDiffLine[] = [];
    while (newLine < end && newLine <= sourceLines.length) {
      lines.push({ kind: "context", text: sourceLines[newLine - 1], oldLine: oldLine++, newLine: newLine++ });
    }
    return lines;
  };
  const expanded = file.hunks.map(hunk => {
    const range = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(hunk.header);
    if (!range) return hunk;
    const oldStart = Number(range[1]) + Number(range[2] === "0");
    const newStart = Number(range[3]) + Number(range[4] === "0");
    const context = contextUntil(newStart);
    oldLine = oldStart + Number(range[2] ?? 1);
    newLine = newStart + Number(range[4] ?? 1);
    return { ...hunk, lines: [...context, ...hunk.lines] };
  });
  const tail = contextUntil(sourceLines.length + 1);
  const lastHunk = expanded.at(-1);
  if (tail.length && lastHunk) lastHunk.lines = lastHunk.lines.concat(tail);
  else if (tail.length) expanded.push({ header: "", lines: tail });
  return expanded;
}
