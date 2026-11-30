import { useId, type ComponentProps, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ActionMenu, DiffStat } from "./primer";
import { Button } from "./index";
import { Octicon } from "./Octicon";

type FileDiffCardProps = {
  id?: string;
  path: string;
  heading?: string;
  collapsed: boolean;
  onToggle: () => void;
  onCopyPath: () => void;
  modeChange?: string;
  expand?: { onClick?: () => void; busy?: boolean; error?: boolean };
  additions: number;
  deletions: number;
  actions: ComponentProps<typeof ActionMenu>["items"];
  highlightEngine?: string;
  children: ReactNode;
};

export function FileDiffCard({ id, path, heading = path, collapsed, onToggle, onCopyPath, modeChange, expand,
  additions, deletions, actions, highlightEngine, children }: FileDiffCardProps) {
  const { t } = useTranslation("repositories");
  const patchId = useId();
  const toggleLabel = t(collapsed ? "diff.expandFile" : "diff.collapseFile", { path });
  const copyLabel = t("diff.copyPath", { path });
  const expandLabel = t("diff.expandAllLines", { path });
  return <section id={id} className="repository-diff__file af-file-diff-card" data-highlight-engine={highlightEngine}>
    <header className="af-file-diff-card__header">
      <div className="af-file-diff-card__path">
        <Button size="small" variant="ghost" className="af-diff-icon" aria-label={toggleLabel} title={toggleLabel}
          aria-expanded={!collapsed} aria-controls={patchId} onClick={onToggle}><Octicon name={collapsed ? "chevron-right" : "chevron-down"}/></Button>
        <h4 title={heading}>{heading}</h4>
        <Button size="small" variant="ghost" className="af-diff-icon" aria-label={copyLabel} title={copyLabel} onClick={onCopyPath}><Octicon name="copy"/></Button>
        {modeChange && <code className="af-file-diff-card__mode">{modeChange}</code>}
        {expand && <Button size="small" variant="ghost" className="af-diff-icon" aria-label={expandLabel} title={expandLabel}
          disabled={!expand.onClick || expand.busy} onClick={expand.onClick}><Octicon name="unfold"/></Button>}
      </div>
      <div className="af-file-diff-card__actions">
        <DiffStat additions={additions} deletions={deletions}/>
        <ActionMenu trigger={<Octicon name="ellipsis"/>} ariaLabel={t("diff.fileActions", { path })}
          triggerVariant="ghost" triggerSize="small" triggerClassName="af-diff-icon" items={actions}/>
      </div>
    </header>
    {expand?.error && <p className="af-file-diff-card__error" role="alert">{t("diff.expandFailed")}</p>}
    <div id={patchId} className="af-file-diff-card__code" hidden={collapsed}>{children}</div>
  </section>;
}

export function FileDiffHunk({ header, onExpand, expanding, expandLabel }: {
  header: string; onExpand?: () => void; expanding?: boolean; expandLabel?: string;
}) {
  return <div className="repository-diff__hunk">
    <span className="af-file-diff-card__hunk-gutter">
      {onExpand && <Button size="small" variant="ghost" className="af-diff-icon" aria-label={expandLabel} title={expandLabel}
        disabled={expanding} onClick={onExpand}><Octicon name="unfold"/></Button>}
    </span>
    <span>{header}</span>
  </div>;
}

export function FileDiffLine({ kind, side, oldNumber, newNumber, marker, children }: {
  kind: "add" | "remove" | "context" | "meta";
  side?: "left" | "right";
  oldNumber?: ReactNode;
  newNumber?: ReactNode;
  marker: string;
  children: ReactNode;
}) {
  return <div className={`repository-diff__line repository-diff__line--${kind}`} data-side={side}>
    {side !== "right" && <span>{oldNumber}</span>}
    {side !== "left" && <span>{newNumber}</span>}
    <span className="af-file-diff-card__marker" aria-hidden="true">{marker}</span>
    <code>{children}</code>
  </div>;
}
