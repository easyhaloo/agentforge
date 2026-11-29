import { Building2, GitCommitHorizontal, MapPin, Users } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { AccountAvatar } from "./AccountAvatar";

const metaIcons = { location: MapPin, commit: GitCommitHorizontal, team: Users, org: Building2 };

export type ProfileMetaItem = {
  icon?: keyof typeof metaIcons | ReactNode;
  text: string;
  linkText?: string;
  href?: string;
};

export type ProfileCardProps = {
  name: string;
  avatarId?: string;
  avatarUrl?: string | null;
  handle?: string;
  status?: { emoji?: string; text: string };
  bio?: string;
  metaItems?: ProfileMetaItem[];
};

export function ProfileCard({ name, avatarId = name, avatarUrl, handle, status, bio, metaItems }: ProfileCardProps) {
  return <span className="af-profile-card">
    {status && <span className="af-profile-card__status">
      {status.emoji && <span aria-hidden="true">{status.emoji} </span>}<span>{status.text}</span>
    </span>}
    <span className="af-profile-card__body">
      <AccountAvatar userId={avatarId} size={48} src={avatarUrl} />
      <span className="af-profile-card__identity">
        <strong>{name}</strong>
        {handle && <span className="af-profile-card__handle">{handle}</span>}
      </span>
      {bio && <span className="af-profile-card__bio">{bio}</span>}
      {!!metaItems?.length && <span className="af-profile-card__meta" role="list">
        {metaItems.map(({ icon, text, linkText, href }, index) => {
          const Icon = typeof icon === "string" && Object.hasOwn(metaIcons, icon) ? metaIcons[icon as keyof typeof metaIcons] : undefined;
          const url = href && URL.canParse(href, window.location.href) ? new URL(href, window.location.href) : undefined;
          return <span className="af-profile-card__item" role="listitem" key={index}>
            {icon != null && <span className="af-profile-card__icon" aria-hidden="true">{Icon ? <Icon size={16} /> : icon}</span>}
            <span>{text}{linkText && (url && (url.protocol === "https:" || url.protocol === "http:")
              ? <a href={href}>{linkText}</a> : linkText)}</span>
          </span>;
        })}
      </span>}
    </span>
  </span>;
}

export type ProfileHovercardProps = {
  children: ReactElement;
  profile?: ProfileCardProps;
  name?: string;
  ariaLabel?: string;
};

export function ProfileHovercard({ children, profile, name = profile?.name, ariaLabel = name }: ProfileHovercardProps) {
  const [open, setOpen] = useState(false);
  const visible = open && Boolean(profile ?? name);
  const root = useRef<HTMLSpanElement>(null);
  const anchor = useRef<HTMLSpanElement>(null);
  const floating = useRef<HTMLSpanElement>(null);
  const timer = useRef<number>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  useLayoutEffect(() => {
    const trigger = anchor.current;
    const panel = floating.current;
    if (!visible || !trigger || !panel) return;
    panel.showPopover?.();
    const position = () => {
      const gap = 8;
      const { left, top, bottom } = trigger.getBoundingClientRect();
      const { width, height } = panel.getBoundingClientRect();
      const { clientWidth, clientHeight } = document.documentElement;
      const below = bottom + gap;
      const above = top - gap - height;
      const preferredTop = below + height > clientHeight - gap && top > clientHeight - bottom ? above : below;
      panel.style.left = `${Math.max(gap, Math.min(left, clientWidth - width - gap))}px`;
      panel.style.top = `${Math.max(gap, Math.min(preferredTop, clientHeight - height - gap))}px`;
    };
    position();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(position) : undefined;
    observer?.observe(panel);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
      panel.hidePopover?.();
    };
  }, [visible]);

  useLayoutEffect(() => {
    if (!visible) return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const active = document.activeElement;
      if (active?.closest('[role="dialog"], [role="menu"]') && !root.current?.contains(active)) return;
      event.preventDefault();
      window.clearTimeout(timer.current);
      if (floating.current?.contains(active)) {
        anchor.current?.querySelector<HTMLElement>('button, a[href], [tabindex]')?.focus();
      }
      setOpen(false);
    };
    window.addEventListener("keydown", dismiss);
    return () => window.removeEventListener("keydown", dismiss);
  }, [visible]);

  if (!profile && !name) return children;

  const schedule = (next: boolean) => {
    window.clearTimeout(timer.current);
    if (next && open) return;
    if (!next && (floating.current?.contains(document.activeElement)
      || root.current?.querySelector(":focus-visible"))) return;
    timer.current = window.setTimeout(() => setOpen(next), next ? 150 : 180);
  };

  return <span className="af-hovercard" ref={root}
    onMouseEnter={() => schedule(true)} onMouseLeave={() => schedule(false)}
    onFocus={event => {
      window.clearTimeout(timer.current);
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(true);
    }}
    onBlur={event => {
      if (event.currentTarget.contains(event.relatedTarget)) return;
      window.clearTimeout(timer.current);
      setOpen(false);
    }}>
    <span className="af-hovercard__anchor" ref={anchor}>{children}</span>
    {visible && <span className="af-hovercard__panel" ref={floating} popover="manual" role="region" aria-label={ariaLabel}>
      <ProfileCard {...(profile ?? { name: name ?? "" })} />
    </span>}
  </span>;
}
