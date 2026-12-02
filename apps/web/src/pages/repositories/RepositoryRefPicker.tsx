import { useId, useState } from "react";
import { X } from "lucide-react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { RepositoryPreviewRef, RepositoryPreviewRefs } from "../../shared/api/identity";
import { Button, Octicon, Popover, SearchInput, Tabs } from "../../shared/ui";
import "./RepositoryRefPicker.css";

type Props = {
  refs: Pick<RepositoryPreviewRefs, "items" | "default_branch">;
  selected?: RepositoryPreviewRef;
  onSelect: (ref: RepositoryPreviewRef) => void;
  allBranchesHref?: string;
  allTagsHref?: string;
};

export function RepositoryRefPicker(props: Props) {
  const { t } = useTranslation("repositories");
  const { selected } = props;

  return <div className="repo-ref-picker">
    <Popover ariaLabel={t("refPicker.title")} triggerClassName="af-button repo-ref-picker__trigger" trigger={<>
      <Octicon name={selected?.kind === "tag" ? "tag" : "git-branch"}/>
      <span title={selected?.name}>{selected?.name ?? t("preview.refAriaLabel")}</span>
      <Octicon name="chevron-down"/>
    </>}>
      {dismiss => <RefPickerPanel {...props} dismiss={dismiss}/>}
    </Popover>
  </div>;
}

export function RefPickerPanel({ refs, selected, dismiss, onSelect, allBranchesHref, allTagsHref, branchesOnly = false, status }: Props & { dismiss: () => void; branchesOnly?: boolean; status?: string }) {
  const { t } = useTranslation(["repositories", "pulls"]);
  const id = useId();
  const [kind, setKind] = useState<RepositoryPreviewRef["kind"]>(branchesOnly ? "branch" : selected?.kind ?? "branch");
  const [query, setQuery] = useState("");
  const search = query.trim().toLowerCase();
  const allHref = kind === "branch" ? allBranchesHref : allTagsHref;
  const matches = refs.items.filter(ref => ref.kind === kind && ref.name.toLowerCase().includes(search));

  const searchLabel = t(branchesOnly ? "pulls:branches.search" : "refPicker.search");
  return <>
    <h3 className="repo-ref-picker__title">{t(branchesOnly ? "pulls:branches.switch" : "refPicker.title")}</h3>
    <SearchInput type="search" className="repo-ref-picker__search" ariaLabel={searchLabel} placeholder={searchLabel}
      debounceMs={0} value={query} onChange={setQuery}/>
    <Button variant="ghost" size="small" className="repo-ref-picker__close" aria-label={t("preview.close")} onClick={dismiss}>
      <X size={16} aria-hidden="true"/>
    </Button>
    {!branchesOnly && <Tabs id={id} className="repo-ref-picker__tabs" ariaLabel={t("preview.refAriaLabel")} value={kind}
      onChange={value => setKind(value === "tag" ? "tag" : "branch")}
      items={[{ key: "branch", label: t("refPicker.branches") }, { key: "tag", label: t("refPicker.tags") }]}/>}
    <div id={`${id}-panel`} className="repo-ref-picker__results" role={branchesOnly ? undefined : "tabpanel"} aria-labelledby={branchesOnly ? undefined : `${id}-tab-${kind}`}>
      {status || matches.length === 0 ? <p role="status">{status || t(branchesOnly ? "pulls:branches.empty" : "refPicker.empty")}</p> : <ul>
        {matches.map(ref => <li key={ref.name}>
          <Button variant="ghost" size="small" aria-current={ref.name === selected?.name && ref.kind === selected.kind ? "true" : undefined}
            onClick={() => { dismiss(); onSelect(ref); }}>
            <span>{ref.name}</span>
            {ref.kind === "branch" && ref.name === refs.default_branch && <small>{t("refPicker.defaultBranch")}</small>}
            <Octicon name="check" className="repo-ref-picker__check"/>
          </Button>
        </li>)}
      </ul>}
    </div>
    {allHref && <Link className="repo-ref-picker__footer" to={allHref} onClick={dismiss}>
      {t(kind === "branch" ? "refPicker.allBranches" : "refPicker.allTags")}
    </Link>}
  </>;
}
