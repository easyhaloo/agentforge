import { Octicon } from "./Octicon";
import type { ReactNode } from "react";
import { Button } from "./index";
import { AccountAvatar } from "./AccountAvatar";

const metaIcons = { location: "location", commit: "git-commit", team: "people", org: "organization" } as const;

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
  action?: { label: string; onClick?: () => void; pressed?: boolean };
};

export function ProfileCard({ name, avatarId = name, avatarUrl, handle, status, bio, metaItems, action }: ProfileCardProps) {
  return <span className="af-profile-card">
    {status && <span className="af-profile-card__status">
      {status.emoji && <span aria-hidden="true">{status.emoji} </span>}<span>{status.text}</span>
    </span>}
    <span className="af-profile-card__body">
      <span className="af-profile-card__header">
        <AccountAvatar userId={avatarId} size={48} src={avatarUrl}/>
        {action && <Button size="small" aria-pressed={action.pressed} onClick={action.onClick}>{action.label}</Button>}
      </span>
      <span className="af-profile-card__identity">
        <strong>{name}</strong>
        {handle && <span className="af-profile-card__handle">{handle}</span>}
      </span>
      {bio && <span className="af-profile-card__bio">{bio}</span>}
      {!!metaItems?.length && <span className="af-profile-card__meta" role="list">
        {metaItems.map(({ icon, text, linkText, href }, index) => {
          const iconName = typeof icon === "string" && Object.hasOwn(metaIcons, icon) ? metaIcons[icon as keyof typeof metaIcons] : undefined;
          const url = href && URL.canParse(href, window.location.href) ? new URL(href, window.location.href) : undefined;
          return <span className="af-profile-card__item" role="listitem" key={index}>
            {icon != null && <span className="af-profile-card__icon" aria-hidden="true">{iconName ? <Octicon name={iconName} size={16} /> : icon}</span>}
            <span>{text}{linkText && (url && (url.protocol === "https:" || url.protocol === "http:")
              ? <a href={href}>{linkText}</a> : linkText)}</span>
          </span>;
        })}
      </span>}
    </span>
  </span>;
}
