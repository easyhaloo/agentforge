import { useTranslation } from "react-i18next";
import { DiffFileTree } from "../../shared/ui";
import { getDiffFileId, getDiffFilePath } from "../repositories/RepositoryDiffViewer";
import type { RepositoryDiffFile } from "../repositories/repositoryDiff";

export function PullRequestFileTree({ files, selectedPath, onSelect }: {
  files: RepositoryDiffFile[]; selectedPath?: string; onSelect: (path: string) => void;
}) {
  const { t } = useTranslation("pulls");
  return <DiffFileTree ariaLabel={t("pulls:files.fileTree")} selectedPath={selectedPath} onSelect={onSelect}
    statusLabels={{ added: t("pulls:files.status.added"), modified: t("pulls:files.status.modified"),
      deleted: t("pulls:files.status.deleted"), renamed: t("pulls:files.status.renamed") }}
    files={files.map(file => {
      const path = getDiffFilePath(file);
      return { ...file, path, id: getDiffFileId(path) };
    })}/>;
}
