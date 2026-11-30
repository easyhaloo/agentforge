import { Clock3, Ellipsis, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent, type HTMLAttributes, type KeyboardEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useDateFormatting } from "../../i18n/format";
import { Button, Input, Popover, Tabs, type ButtonProps, type TabsProps } from "./index";
import { AccountAvatar } from "./AccountAvatar";
import { Octicon } from "./Octicon";

/* ==========================================================================
   CounterLabel
   ========================================================================== */

export interface CounterLabelProps extends HTMLAttributes<HTMLSpanElement> {
  scheme?: "primary" | "secondary";
  children: ReactNode;
}

export function CounterLabel({
  scheme = "primary",
  className = "",
  children,
  ...rest
}: CounterLabelProps) {
  return (
    <span
      {...rest}
      className={`af-counter ${scheme === "secondary" ? "af-counter--secondary" : ""} ${className}`.trim()}
    >
      {children}
    </span>
  );
}

/* ==========================================================================
   Label (Semantic Pill)
   ========================================================================== */

export type LabelVariant = "default" | "accent" | "success" | "done" | "attention" | "danger";

export interface LabelProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: LabelVariant;
  children: ReactNode;
}

export function Label({
  variant = "default",
  className = "",
  children,
  ...rest
}: LabelProps) {
  const variantClass = variant === "default" ? "" : `af-label--${variant}`;
  return (
    <span {...rest} className={`af-label ${variantClass} ${className}`.trim()}>
      {children}
    </span>
  );
}

/* ==========================================================================
   StateLabel (Solid Emphasis Status Pill)
   ========================================================================== */

export type StateLabelStatus = "open" | "merged" | "closed" | "draft";

export interface StateLabelProps extends HTMLAttributes<HTMLSpanElement> {
  status: StateLabelStatus;
  size?: "small" | "medium";
  icon?: ReactNode;
  children: ReactNode;
}

export function StateLabel({
  status,
  size = "medium",
  icon,
  className = "",
  children,
  ...rest
}: StateLabelProps) {
  return (
    <span
      {...rest}
      className={`af-state-label af-state-label--${status} ${size === "small" ? "af-state-label--small" : ""} ${className}`.trim()}
    >
      {icon && <span aria-hidden="true">{icon}</span>}
      {children}
    </span>
  );
}

/* ==========================================================================
   BranchChip
   ========================================================================== */

export interface BranchChipProps extends HTMLAttributes<HTMLSpanElement> {
  children: ReactNode;
}

export function BranchChip({ className = "", children, ...rest }: BranchChipProps) {
  return (
    <span {...rest} className={`af-branch-chip ${className}`.trim()}>
      {children}
    </span>
  );
}

/* ==========================================================================
   BorderBox (Box / Header / Row)
   ========================================================================== */

export interface BorderBoxProps extends HTMLAttributes<HTMLDivElement> {
  danger?: boolean;
  children: ReactNode;
}

export function BorderBox({ danger = false, className = "", children, ...rest }: BorderBoxProps) {
  return (
    <div {...rest} className={`af-box ${danger ? "af-box--danger" : ""} ${className}`.trim()}>
      {children}
    </div>
  );
}

export interface BorderBoxHeaderProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
}

export function BorderBoxHeader({ className = "", children, ...rest }: BorderBoxHeaderProps) {
  return (
    <div {...rest} className={`af-box__header ${className}`.trim()}>
      {children}
    </div>
  );
}

export interface BorderBoxRowProps extends HTMLAttributes<HTMLDivElement> {
  hoverable?: boolean;
  children: ReactNode;
}

export function BorderBoxRow({
  hoverable = false,
  className = "",
  children,
  ...rest
}: BorderBoxRowProps) {
  return (
    <div
      {...rest}
      className={`af-box__row ${hoverable ? "af-box__row--hover" : ""} ${className}`.trim()}
    >
      {children}
    </div>
  );
}

/* ==========================================================================
   Subhead
   ========================================================================== */

export interface SubheadProps {
  heading: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  danger?: boolean;
  as?: "h1" | "h2" | "h3";
  className?: string;
}

export function Subhead({
  heading,
  description,
  actions,
  danger = false,
  as: HeadingTag = "h2",
  className = "",
}: SubheadProps) {
  return (
    <div className={`af-subhead ${danger ? "af-subhead--danger" : ""} ${className}`.trim()}>
      <div className="af-subhead__copy">
        <HeadingTag className="af-subhead__heading">{heading}</HeadingTag>
        {description && <p className="af-subhead__description">{description}</p>}
      </div>
      {actions && <div className="af-subhead__actions">{actions}</div>}
    </div>
  );
}

/* ==========================================================================
   UnderlineNav
   ========================================================================== */

export interface UnderlineNavItem {
  key: string;
  label: ReactNode;
  icon?: ReactNode;
  counter?: number | string;
  disabled?: boolean;
}

export interface UnderlineNavProps {
  items: readonly UnderlineNavItem[];
  activeKey: string;
  onChange: (key: string) => void;
  ariaLabel: string;
  className?: string;
}

export function UnderlineNav({
  items,
  activeKey,
  onChange,
  ariaLabel,
  className = "",
}: UnderlineNavProps) {
  return (
    <nav className={`af-underline-nav ${className}`.trim()} aria-label={ariaLabel}>
      {items.map((item) => {
        const active = item.key === activeKey;
        return (
          <button
            key={item.key}
            type="button"
            disabled={item.disabled}
            aria-current={active ? "page" : undefined}
            className={`af-underline-nav__item ${active ? "is-active" : ""}`.trim()}
            onClick={() => onChange(item.key)}
          >
            <span className="af-underline-nav__pill">
              {item.icon && (
                <span className="af-underline-nav__icon" aria-hidden="true">
                  {item.icon}
                </span>
              )}
              <span>{item.label}</span>
              {item.counter !== undefined && <CounterLabel>{item.counter}</CounterLabel>}
            </span>
          </button>
        );
      })}
    </nav>
  );
}

/* ==========================================================================
   ActionList (List / Group / Item)
   ========================================================================== */

export interface ActionListProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
}

export function ActionList({ className = "", children, ...rest }: ActionListProps) {
  return (
    <div {...rest} className={`af-action-list ${className}`.trim()}>
      {children}
    </div>
  );
}

export interface ActionListGroupProps {
  title?: string;
  children: ReactNode;
  className?: string;
}

export function ActionListGroup({ title, children, className = "" }: ActionListGroupProps) {
  return (
    <div className={`af-action-list__group ${className}`.trim()}>
      {title && <div className="af-action-list__group-title">{title}</div>}
      <div className="af-action-list">{children}</div>
    </div>
  );
}

export interface ActionListItemProps {
  active?: boolean;
  danger?: boolean;
  disabled?: boolean;
  leadingIcon?: ReactNode;
  trailingVisual?: ReactNode;
  onClick?: () => void;
  className?: string;
  children: ReactNode;
}

export function ActionListItem({
  active = false,
  danger = false,
  disabled = false,
  leadingIcon,
  trailingVisual,
  onClick,
  className = "",
  children,
}: ActionListItemProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-current={active ? "page" : undefined}
      onClick={onClick}
      className={`af-action-list__item ${active ? "is-active" : ""} ${danger ? "af-action-list__item--danger" : ""} ${className}`.trim()}
    >
      <span className="af-action-list__lead">
        {leadingIcon && (
          <span className="af-action-list__icon" aria-hidden="true">
            {leadingIcon}
          </span>
        )}
        <span>{children}</span>
      </span>
      {trailingVisual}
    </button>
  );
}

export interface ActionMenuItem {
  id: string;
  label: ReactNode;
  icon?: ReactNode;
  href?: string;
  to?: string;
  onSelect?: () => void;
  disabled?: boolean;
  checked?: boolean;
  checkable?: "radio" | "checkbox";
}

export interface ActionMenuProps {
  trigger: ReactNode;
  triggerVariant?: ButtonProps["variant"];
  triggerSize?: ButtonProps["size"];
  triggerClassName?: string;
  ariaLabel: string;
  items: readonly ActionMenuItem[];
}

export function ActionMenu({ trigger, triggerVariant = "secondary", triggerSize = "middle", triggerClassName = "", ariaLabel, items }: ActionMenuProps) {
  return <Popover trigger={trigger} ariaLabel={ariaLabel} role="menu" fitViewport
    triggerClassName={`af-button af-button--${triggerVariant} af-button--${triggerSize} ${triggerClassName}`.trim()}>
    {dismiss => <ActionList onKeyDown={event => {
      const keys = ["ArrowDown", "ArrowUp", "Home", "End"];
      if (!keys.includes(event.key)) return;
      event.preventDefault();
      const enabled = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role^="menuitem"]:not(:disabled)'));
      if (!enabled.length) return;
      const index = enabled.findIndex(item => item === event.target);
      const step = event.key === "ArrowDown" ? 1 : -1;
      const next = event.key === "Home" ? 0 : event.key === "End" ? enabled.length - 1
        : (index + step + enabled.length) % enabled.length;
      enabled[next]?.focus();
    }}>
      {items.map(({ id, label, icon, href, to, onSelect, disabled, checked, checkable }) => {
        const content = <span className="af-action-list__lead">
          {icon && <span className="af-action-list__icon" aria-hidden="true">{icon}</span>}{label}
        </span>;
        const props = {
          role: checkable ? `menuitem${checkable}` : "menuitem",
          "aria-checked": checkable ? checked : undefined,
          className: "af-action-list__item",
          tabIndex: -1,
          onClick: () => { dismiss(); onSelect?.(); },
        };
        const onLinkKeyDown = (event: KeyboardEvent<HTMLAnchorElement>) => {
          if (event.key !== " ") return;
          event.preventDefault();
          event.currentTarget.click();
        };
        if (!disabled && to) return <Link key={id} to={to} {...props} onKeyDown={onLinkKeyDown}>{content}</Link>;
        if (!disabled && href) return <a key={id} href={href} {...props} onKeyDown={onLinkKeyDown}>{content}</a>;
        return <button key={id} type="button" disabled={disabled} {...props}>{content}</button>;
      })}
    </ActionList>}
  </Popover>;
}

export type SegmentedControlProps = Omit<TabsProps, "className">;

export function SegmentedControl(props: SegmentedControlProps) {
  return <Tabs {...props} className="af-segmented-control"/>;
}

export interface CopyFieldProps {
  value: string;
  ariaLabel: string;
  copyAriaLabel: string;
  copiedLabel: string;
  monospace?: boolean;
}

export function CopyField({ value, ariaLabel, copyAriaLabel, copiedLabel, monospace = true }: CopyFieldProps) {
  const { t } = useTranslation("common");
  const [feedback, setFeedback] = useState<{ value: string; success: boolean }>();
  const timeout = useRef<number>(undefined);
  const attempt = useRef(0);
  useEffect(() => {
    setFeedback(undefined);
    return () => {
      attempt.current++;
      window.clearTimeout(timeout.current);
    };
  }, [value]);
  const status = feedback?.value === value ? feedback : undefined;

  async function copy() {
    const current = ++attempt.current;
    window.clearTimeout(timeout.current);
    let success = false;
    try {
      await navigator.clipboard.writeText(value);
      success = true;
    } catch {
      // Keep the field selectable when clipboard permission is unavailable.
    }
    if (current !== attempt.current) return;
    setFeedback({ value, success });
    timeout.current = window.setTimeout(() => setFeedback(undefined), 2000);
  }

  return <div className="af-copy-field">
    <div className="af-copy-field__controls">
      <Input readOnly value={value} aria-label={ariaLabel} className={monospace ? "af-copy-field__mono" : undefined}/>
      <Button onClick={() => void copy()} aria-label={status?.success ? copiedLabel : copyAriaLabel}
        title={status?.success ? copiedLabel : copyAriaLabel}><Octicon name={status?.success ? "check" : "copy"}/></Button>
    </div>
    <span role="status" className={status && !status.success ? "af-copy-field__error" : "af-copy-field__status"}>
      {status?.success ? copiedLabel : status ? t("components.copyFailed") : ""}
    </span>
  </div>;
}

/* ==========================================================================
   DiffStat (+N / -M & 5 proportional blocks)
   ========================================================================== */

export type DiffStatBlock = "add" | "del" | "neutral";

export function computeDiffStatBlocks(additions: number, deletions: number): DiffStatBlock[] {
  const adds = Math.max(0, Math.floor(additions));
  const dels = Math.max(0, Math.floor(deletions));
  const total = adds + dels;
  if (total === 0) {
    return ["neutral", "neutral", "neutral", "neutral", "neutral"];
  }
  if (total < 5) {
    return [
      ...Array<DiffStatBlock>(adds).fill("add"),
      ...Array<DiffStatBlock>(dels).fill("del"),
      ...Array<DiffStatBlock>(5 - total).fill("neutral"),
    ];
  }
  let addBlocks = Math.round((adds / total) * 5);
  if (adds > 0 && addBlocks === 0) addBlocks = 1;
  if (dels > 0 && addBlocks === 5) addBlocks = 4;
  const delBlocks = 5 - addBlocks;
  return [
    ...Array<DiffStatBlock>(addBlocks).fill("add"),
    ...Array<DiffStatBlock>(delBlocks).fill("del"),
  ];
}

export interface DiffStatProps extends HTMLAttributes<HTMLSpanElement> {
  additions: number;
  deletions: number;
  showBlocks?: boolean;
}

export function DiffStat({
  additions,
  deletions,
  showBlocks = true,
  className = "",
  ...rest
}: DiffStatProps) {
  const adds = Math.max(0, Math.floor(additions));
  const dels = Math.max(0, Math.floor(deletions));
  const blocks = showBlocks ? computeDiffStatBlocks(adds, dels) : [];
  return (
    <span
      {...rest}
      aria-label={rest["aria-label"] ?? `+${adds} -${dels}`}
      className={`af-diff-stat ${className}`.trim()}
    >
      <span className="af-diff-stat__add">+{adds}</span>
      <span className="af-diff-stat__del">-{dels}</span>
      {showBlocks && (
        <span className="af-diff-stat__blocks" aria-hidden="true">
          {blocks.map((kind, index) => (
            <span key={index} className={`af-diff-stat__block af-diff-stat__block--${kind}`} />
          ))}
        </span>
      )}
    </span>
  );
}

export type CommitCheckStatus = "passed" | "pending" | "failed";
export interface CommitCheck {
  id: string;
  name: string;
  status: CommitCheckStatus;
  detailsTo?: string;
}

function CommitCheckIcon({ status }: { status: CommitCheckStatus }) {
  return <span className={`af-commit-check__icon af-commit-check__icon--${status}`} aria-hidden="true">
    {status === "passed" ? <Octicon name="check"/> : status === "failed" ? <X size={16}/> : <Clock3 size={16}/>}
  </span>;
}

function CommitChecksPopover({ checks }: { checks: readonly CommitCheck[] }) {
  const { t } = useTranslation("common");
  if (!checks.length) return null;
  const status = checks.some(check => check.status === "failed") ? "failed"
    : checks.some(check => check.status === "pending") ? "pending" : "passed";
  const label = t("commitBar.checks");
  return <div className="af-commit-checks">
    <Popover dismissOnBlur ariaLabel={label} triggerTitle={`${label} · ${t(`commitBar.status.${status}`)}`}
      triggerClassName="af-commit-bar__pill" trigger={<CommitCheckIcon status={status}/>}>
      <strong>{label}</strong>
      <ul>
        {checks.map(check => <li key={check.id}>
          <CommitCheckIcon status={check.status}/>
          <div className="af-commit-checks__result">
            <strong>{check.name}</strong>
            <span>{t(`commitBar.status.${check.status}`)}</span>
          </div>
          {check.detailsTo && <Link to={check.detailsTo} aria-label={t("commitBar.detailsFor", { name: check.name })}>{t("commitBar.details")}</Link>}
        </li>)}
      </ul>
    </Popover>
  </div>;
}

export interface LatestCommitSummary {
  author: string;
  avatarUrl?: string;
  subject: string;
  authoredAt: string;
  body?: string;
  pullRequest?: { number: number; to: string };
  diffStat?: Pick<DiffStatProps, "additions" | "deletions">;
  checks?: readonly CommitCheck[];
}

function CommitSubjectPreview({ commit, to, time }: { commit: LatestCommitSummary; to: string; time: ReactNode }) {
  const { t } = useTranslation("common");
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const cardId = useId();
  const subject = useRef<HTMLAnchorElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<number>(undefined);
  const open = !dismissed && (hovered || focused);

  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  useEffect(() => {
    if (!open) return;
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const activeElement = document.activeElement;
      if (activeElement?.closest('[role="dialog"], [role="menu"], dialog[open]')) return;
      if (card.current?.contains(activeElement)) subject.current?.focus();
      setDismissed(true);
    };
    document.addEventListener("keydown", onEscape);
    return () => document.removeEventListener("keydown", onEscape);
  }, [open]);

  return <div className="af-commit-bar__subject"
    onPointerEnter={event => {
      if (event.pointerType !== "mouse") return;
      window.clearTimeout(closeTimer.current);
      if (!hovered) setDismissed(false);
      setHovered(true);
    }}
    onPointerLeave={event => {
      if (event.pointerType !== "mouse") return;
      closeTimer.current = window.setTimeout(() => setHovered(false), 180);
    }}
    onFocus={event => {
      if (event.currentTarget.contains(event.relatedTarget)) return;
      setFocused(true);
      setDismissed(false);
    }}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
    <Link ref={subject} to={to} aria-describedby={open ? cardId : undefined}>{commit.subject}</Link>
    {open && <div ref={card} className="af-commit-bar__preview">
      <div className="af-commit-bar__card" aria-label={t("commitBar.preview")} role="group">
        <strong>{commit.subject}</strong>
        <div id={cardId} className="af-commit-bar__preview-info">
          {commit.body?.trim() && <div className="af-commit-bar__message">{commit.body}</div>}
          <span>{commit.author} · {time}</span>
        </div>
        {(commit.pullRequest || commit.diffStat) && <div className="af-commit-bar__preview-meta">
          {commit.pullRequest && <Link to={commit.pullRequest.to}>{t("commitBar.pullRequest", { number: commit.pullRequest.number })}</Link>}
          {commit.diffStat && <DiffStat {...commit.diffStat}/>}
        </div>}
      </div>
    </div>}
  </div>;
}

export interface LatestCommitBarProps {
  sha: string;
  commit?: LatestCommitSummary;
  commitTo: string;
  historyTo: string;
  commitCount?: number;
  fallback?: ReactNode;
  className?: string;
}

export function LatestCommitBar({ sha, commit, commitTo, historyTo, commitCount, fallback, className }: LatestCommitBarProps) {
  return <header className={["af-commit-bar", className].filter(Boolean).join(" ")}>
    <LatestCommitBarContent key={sha} sha={sha} commit={commit} commitTo={commitTo} historyTo={historyTo}
      commitCount={commitCount} fallback={fallback}/>
  </header>;
}

function LatestCommitBarContent({ sha, commit, commitTo, historyTo, commitCount, fallback }: LatestCommitBarProps) {
  const { t, i18n } = useTranslation("common");
  const { formatDateTime, formatRelativeTime } = useDateFormatting();
  const [expanded, setExpanded] = useState(false);
  const bodyId = useId();
  const body = commit?.body?.trim() ? commit.body : undefined;
  const time = commit?.authoredAt && <time dateTime={commit.authoredAt} title={formatDateTime(commit.authoredAt)}>{formatRelativeTime(commit.authoredAt)}</time>;
  const countLabel = commitCount === undefined ? t("commitBar.history") : t("commitBar.count", {
    count: commitCount, formattedCount: new Intl.NumberFormat(i18n.resolvedLanguage).format(commitCount),
  });
  const toggleLabel = t(expanded ? "commitBar.hideMessage" : "commitBar.showMessage");

  return <>
    <div className="af-commit-bar__row">
      <div className="af-commit-bar__main">
        {commit ? <>
          <span className="af-commit-bar__author"><AccountAvatar userId={commit.author} size={22} src={commit.avatarUrl}/>{commit.author}</span>
          <CommitSubjectPreview commit={commit} to={commitTo} time={time}/>
          {body && <button type="button" className="af-commit-bar__pill af-commit-bar__toggle" aria-label={toggleLabel}
            aria-expanded={expanded} aria-controls={bodyId} title={toggleLabel} onClick={() => setExpanded(value => !value)}>
            <Ellipsis size={16} aria-hidden="true"/>
          </button>}
          {commit.checks && <CommitChecksPopover checks={commit.checks}/>}
        </> : fallback}
      </div>
      <div className="af-commit-bar__details">
        {sha && <Link to={commitTo} title={sha}><code>{sha.slice(0, 7)}</code></Link>}
        {time}
        <Link className="af-commit-bar__pill af-commit-bar__history" to={historyTo}><Octicon name="history"/>{countLabel}</Link>
      </div>
    </div>
    {body && <div id={bodyId} className="af-commit-bar__body af-commit-bar__message" hidden={!expanded}>{body}</div>}
  </>;
}

/* ==========================================================================
   FileStatusBadge (A / M / D / R)
   ========================================================================== */

export type FileStatus = "added" | "modified" | "deleted" | "renamed";

const fileStatusLetter: Record<FileStatus, string> = {
  added: "A",
  modified: "M",
  deleted: "D",
  renamed: "R",
};

export interface FileStatusBadgeProps extends HTMLAttributes<HTMLSpanElement> {
  status: FileStatus;
}

export function FileStatusBadge({
  status,
  className = "",
  title,
  ...rest
}: FileStatusBadgeProps) {
  return (
    <span
      {...rest}
      title={title ?? status}
      aria-label={rest["aria-label"] ?? status}
      className={`af-file-status af-file-status--${status} ${className}`.trim()}
    >
      {fileStatusLetter[status]}
    </span>
  );
}

/* ==========================================================================
   ButtonGroup
   ========================================================================== */

export interface ButtonGroupProps extends HTMLAttributes<HTMLDivElement> {
  ariaLabel?: string;
  children: ReactNode;
}

export function ButtonGroup({
  ariaLabel,
  className = "",
  children,
  ...rest
}: ButtonGroupProps) {
  return (
    <div
      {...rest}
      role="group"
      aria-label={ariaLabel ?? rest["aria-label"]}
      className={`af-button-group ${className}`.trim()}
    >
      {children}
    </div>
  );
}

/* ==========================================================================
   FilterBar (Query Search + Prefix + Trailing Controls + Primary Action)
   ========================================================================== */

export interface FilterBarProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit?: (value: string) => void;
  onClear?: () => void;
  placeholder?: string;
  ariaLabel?: string;
  clearAriaLabel?: string;
  filterPrefix?: ReactNode;
  trailingControls?: ReactNode;
  primaryAction?: ReactNode;
  debounceMs?: number;
  clearable?: boolean;
  className?: string;
}

export function FilterBar({
  value,
  onChange,
  onSubmit,
  onClear,
  placeholder,
  ariaLabel = "Filter",
  clearAriaLabel = "Clear filter",
  filterPrefix,
  trailingControls,
  primaryAction,
  debounceMs = 300,
  clearable = true,
  className = "",
}: FilterBarProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const isFirstRender = useRef(true);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    if (!onSubmit || debounceMs <= 0) return;
    const timer = window.setTimeout(() => onSubmit(value), debounceMs);
    return () => window.clearTimeout(timer);
  }, [value, debounceMs, onSubmit]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit?.(value);
  };

  const handleClear = () => {
    onChange("");
    onClear?.();
    onSubmit?.("");
    inputRef.current?.focus();
  };

  return (
    <form className={`af-filter-bar ${className}`.trim()} onSubmit={handleSubmit} role="search">
      <div className={`af-filter-bar__query ${filterPrefix ? "af-filter-bar__query--with-prefix" : ""}`.trim()}>
        {filterPrefix && <div className="af-filter-bar__prefix">{filterPrefix}</div>}
        <div className="af-filter-bar__input-wrap">
          <input
            ref={inputRef}
            type="text"
            className="af-filter-bar__input"
            value={value}
            placeholder={placeholder}
            aria-label={ariaLabel}
            onChange={(event) => onChange(event.target.value)}
          />
          {clearable && value.length > 0 && (
            <button
              type="button"
              className="af-filter-bar__clear"
              aria-label={clearAriaLabel}
              onClick={handleClear}
            >
              ×
            </button>
          )}
        </div>
      </div>
      {trailingControls && <div className="af-filter-bar__trailing">{trailingControls}</div>}
      {primaryAction && <div className="af-filter-bar__primary">{primaryAction}</div>}
    </form>
  );
}
