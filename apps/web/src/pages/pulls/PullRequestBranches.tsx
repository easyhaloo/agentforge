import { useEffect, useState } from "react";
import { Check, ChevronDown, Copy, RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { repositoryPreviewAPI, type RepositoryPreviewRefs } from "../../shared/api/identity";
import { Button, Popover } from "../../shared/ui";
import { RefPickerPanel } from "../repositories/RepositoryRefPicker";

type Branch = { repository: string; repositoryHref: string; branch: string };

function BranchLink({ repository, repositoryHref, branch }: Branch) {
  return <Popover role="tooltip" triggerMode="hover" fitViewport className="pull-branch-tooltip pull-branch-link"
    trigger={<Link to={`${repositoryHref}?${new URLSearchParams({ ref: branch })}`}><code>{branch}</code></Link>}>
    {repository}:{branch}
  </Popover>;
}

type BaseBranchProps = Branch & {
  organizationID: string;
  source: string;
  busy: boolean;
  onSelect?: (branch: string) => void;
};

export function PullRequestBaseBranch({ organizationID, source, busy, onSelect, ...branch }: BaseBranchProps) {
  const { t } = useTranslation("pulls");
  return <div className="pull-branch">
    <BranchLink {...branch}/>
    {onSelect && <Popover className="repo-ref-picker pull-base-picker" ariaLabel={t("branches.switch")}
      triggerAriaLabel={t("branches.switch")} triggerClassName="pull-branch-action"
      trigger={<ChevronDown size={14} aria-hidden="true"/>} fitViewport topLayer disabled={busy}>
      {dismiss => <BasePicker organizationID={organizationID} repository={branch.repository} base={branch.branch} source={source}
        dismiss={dismiss} onSelect={onSelect}/>}
    </Popover>}
  </div>;
}

function BasePicker({ organizationID, repository, base, source, dismiss, onSelect }: {
  organizationID: string; repository: string; base: string; source: string; dismiss: () => void; onSelect: (branch: string) => void;
}) {
  const { t } = useTranslation(["pulls", "common"]);
  const [refs, setRefs] = useState<RepositoryPreviewRefs>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    void repositoryPreviewAPI.refs(organizationID, repository).then(result => { if (live) setRefs(result); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [organizationID, repository]);
  const items = refs?.items.filter(ref => ref.kind === "branch" && ref.name !== source) ?? [];
  return <RefPickerPanel branchesOnly refs={{ items, default_branch: refs?.default_branch ?? "" }}
    selected={items.find(ref => ref.name === base)} dismiss={dismiss}
    status={failed ? t("branches.loadFailed") : refs ? undefined : t("common:components.loading")}
    onSelect={ref => { if (ref.name !== base) onSelect(ref.name); }}/>;
}

export function PullRequestSourceBranch({ showUpdate, onUpdate, ...branch }: Branch & {
  showUpdate: boolean; onUpdate?: () => void;
}) {
  const { t } = useTranslation(["pulls", "common"]);
  const [copyStatus, setCopyStatus] = useState<"copied" | "failed">();
  useEffect(() => {
    if (!copyStatus) return;
    const timer = window.setTimeout(() => setCopyStatus(undefined), 2000);
    return () => window.clearTimeout(timer);
  }, [copyStatus]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(branch.branch);
      setCopyStatus("copied");
    } catch { setCopyStatus("failed"); }
  };
  const copyLabel = t("branches.copy");
  const copyFeedback = copyStatus === "copied" ? t("branches.copied") : copyStatus === "failed" ? t("common:components.copyFailed") : "";
  const updateLabel = t("branches.update");
  const CopyIcon = copyStatus === "copied" ? Check : Copy;
  return <div className="pull-branch">
    <BranchLink {...branch}/>
    <Popover role="tooltip" triggerMode="hover" fitViewport className="pull-branch-tooltip"
      trigger={<Button variant="ghost" size="small" className="pull-branch-action" aria-label={copyLabel} onClick={() => void copy()}>
        <CopyIcon size={14} aria-hidden="true"/>
      </Button>}>
      {copyFeedback || copyLabel}
    </Popover>
    <span className="pull-visually-hidden" role="status">{copyFeedback}</span>
    {showUpdate && <Popover role="tooltip" triggerMode="hover" fitViewport className="pull-branch-tooltip"
      trigger={<Button variant="ghost" size="small" className="pull-branch-action" aria-label={t("branches.updateSource")} aria-disabled={!onUpdate} onClick={() => onUpdate?.()}>
        <RefreshCw size={14} aria-hidden="true"/>
      </Button>}>
      {onUpdate ? updateLabel : t("branches.updateUnavailable")}
    </Popover>}
  </div>;
}
