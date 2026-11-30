import type { ReactElement } from "react";
import { Popover } from "./index";
import { BranchChip, DiffStat, Label, type LabelProps } from "./primer";

type CommitMetaHovercardProps = {
  trigger: ReactElement;
  ariaLabel: string;
  title: string;
  reference?: string;
  status?: { label: string; variant?: LabelProps["variant"] };
  branch?: string;
  author?: string;
  time?: { dateTime: string; label: string };
  stats?: { additions: number; deletions: number };
};

// Both commit and changeset previews can render from a reference alone.
export function CommitMetaHovercard({ trigger, ariaLabel, title, reference, status, branch, author, time, stats }: CommitMetaHovercardProps) {
  return <Popover trigger={trigger} triggerMode="hover" ariaLabel={ariaLabel}>
    <span className="af-commit-meta-hovercard">
      <strong>{title}</strong>
      {reference && <code>{reference}</code>}
      {(status || branch || author || time || stats) && <span className="af-commit-meta-hovercard__detail">
        {status && <Label variant={status.variant}>{status.label}</Label>}
        {branch && <BranchChip>{branch}</BranchChip>}
        {author && <span>{author}</span>}
        {time && <time dateTime={time.dateTime}>{time.label}</time>}
        {stats && <DiffStat {...stats}/>}
      </span>}
    </span>
  </Popover>;
}

export { CommitMetaHovercard as ChangesetHovercard };
