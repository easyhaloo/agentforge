import { Fragment, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { repositoryPreviewAPI, type RepositoryMetadata } from "../../shared/api/identity";
import { Button, IconButton, Label, Octicon, RichPicker } from "../../shared/ui";
import { parseRepositoryDiff } from "../repositories/repositoryDiff";
import { branchPair, type BranchPair, type ComposerRow, type Preview } from "./changeset-creation";

type Props = {
  org: string; row: ComposerRow; number: number; repositories: RepositoryMetadata[]; used: Set<string>;
  onChange: (pair: BranchPair) => void; onRemove: () => void;
  onCompared: (pair: BranchPair, preview: Preview | null) => void;
};

export function ChangesetCreateTarget({ org, row: { id, pair, preview }, number, repositories, used, onChange, onRemove, onCompared }: Props) {
  const { t } = useTranslation("changesets");
  const { repository, base, source } = pair;
  const [refs, setRefs] = useState<{ repository: string; branches: string[] | null }>();
  const [retry, setRetry] = useState(0);
  const branches = refs?.repository === repository ? refs.branches : undefined;
  const ready = Boolean(branches?.includes(base) && branches.includes(source));
  useEffect(() => {
    let current = true;
    queueMicrotask(() => {
      if (!current) return;
      void repositoryPreviewAPI.refs(org, repository).then(({ items }) => {
        if (current) setRefs({ repository, branches: items.filter(ref => ref.kind === "branch").map(ref => ref.name) });
      }, () => { if (current) setRefs({ repository, branches: null }); });
    });
    return () => { current = false; };
  }, [org, repository, retry]);
  useEffect(() => {
    if (!ready) return;
    let current = true;
    void repositoryPreviewAPI.compareBranches(org, repository, base, source).then(data => {
      if (current) onCompared(pair, data.head_sha ? { ...data, commits: data.commits ?? [], fileCount: parseRepositoryDiff(data.patch).length } : null);
    }, () => { if (current) onCompared(pair, null); });
    return () => { current = false; };
  }, [org, pair, ready, repository, base, source, onCompared]);

  const branchIcon = <Octicon name="git-branch" size={16} />;
  const branchOptions = (branches ?? []).map(name => ({ value: name, label: name, icon: branchIcon }));
  const prefix = `changeset-target-${id}`;
  const changed = Boolean(preview && (preview.commits.length || preview.fileCount));
  const failed = branches === null || preview === null;
  const [message, variant] = compareStatus();
  function compareStatus() {
    if (branches === undefined) return ["create.branchesLoading", "default"] as const;
    if (branches === null) return ["composer.refsFailed", "danger"] as const;
    if (!branches.length) return ["create.branchesEmpty", "attention"] as const;
    if (preview === null) return ["composer.compareFailed", "danger"] as const;
    if (changed) return ["composer.ready", "success"] as const;
    if (preview) return ["composer.noChanges", "attention"] as const;
    return [ready ? "create.compareLoading" : "composer.choosePair", "default"] as const;
  }

  return <div role="group" aria-label={t("composer.row", { number })} className="changeset-target">
    <span id={`${prefix}-repo-caption`} className="af-rich-picker__sr-only">{t("create.repositoryLabel")}</span>
    <RichPicker id={`${prefix}-repo`} aria-labelledby={`${prefix}-repo-caption`} label={t("create.repositoryLabel")}
      searchLabel={t("create.searchRepositories")} value={repository} options={repositories.map(item => ({
        value: item.slug, label: item.slug, icon: <Octicon name="repo" size={16} />,
        disabled: item.slug !== repository && used.has(item.slug), description: t("create.defaultBranch", { branch: item.default_branch }),
      }))} onChange={slug => {
        const next = repositories.find(item => item.slug === slug);
        if (next && next.slug !== repository && !used.has(slug)) onChange(branchPair(next));
      }} />
    {(["base", "source"] as const).map(key => <Fragment key={key}>
      {key === "source" && <Octicon name="arrow-left" size={16} className="changeset-target__arrow" />}
      <span id={`${prefix}-${key}-caption`} className="af-rich-picker__sr-only">{t(`composer.${key}`)}</span>
      <RichPicker id={`${prefix}-${key}`} aria-labelledby={`${prefix}-${key}-caption`} label={t("composer.chooseBranch")}
        prefix={t(key === "base" ? "composer.basePrefix" : "composer.comparePrefix")}
        value={pair[key]} options={branchOptions} searchLabel={t("create.searchBranches")} disabled={!branches?.length}
        onChange={value => { if (value !== pair[key]) onChange({ ...pair, [key]: value }); }} />
    </Fragment>)}
    <div className="changeset-target__feedback">
      <Label multiline role="status" variant={variant}>
        {changed ? <Octicon name="check" /> : (failed || preview) && <Octicon name="alert" />}{t(message)}
      </Label>
      {failed && <Button onClick={() => {
        if (branches === null) { setRefs(undefined); setRetry(n => n + 1); } else onChange({ ...pair });
      }}>{t("composer.retry")}</Button>}
    </div>
    <IconButton variant="danger-ghost" icon="trash" disabled={used.size === 1} aria-label={t("composer.remove")} onClick={onRemove} />
  </div>;
}
