import { useTranslation } from "react-i18next";
import { AccountAvatar } from "./AccountAvatar";
import { Popover } from "./index";
import { ProfileCard, type ProfileCardProps } from "./ProfileCard";

export type CommitAuthor = { name: string; avatarUrl?: string | null; onClick?: () => void; profile?: ProfileCardProps };

export function CommitAuthorByline({ authors, authoredLabel, authoredAt, authoredTitle, collapseAuthors = false }: {
  authors: CommitAuthor[]; authoredLabel: string; authoredAt: string; authoredTitle?: string; collapseAuthors?: boolean;
}) {
  const { t, i18n } = useTranslation("repositories");
  const namedAuthors = authors.filter(author => author.name);
  const collapsed = collapseAuthors && namedAuthors.length >= 3;
  const authorParts = new Intl.ListFormat(i18n?.language, { type: "conjunction" }).formatToParts(namedAuthors.map(author => author.name));
  let authorIndex = 0;
  return <span className="af-commit-card__byline">
    {namedAuthors.length > 0 && <span className="af-commit-card__byline">
      <span className="af-commit-card__avatars">
        {(collapsed ? namedAuthors.slice(0, 3) : namedAuthors).map((author, index) => {
          const avatar = <AccountAvatar userId={author.profile?.avatarId ?? author.name} size={16}
            src={author.avatarUrl ?? author.profile?.avatarUrl} />;
          if (!author.profile) return <span key={index}>{avatar}</span>;
          const label = t("repositories:browser.profileCardAria", { name: author.name });
          return <Popover key={index} triggerMode="hover" ariaLabel={label} trigger={
            <button type="button" className="af-commit-card__author" aria-label={label}
              tabIndex={collapsed ? undefined : -1} onClick={author.onClick}>{avatar}</button>
          }><ProfileCard {...author.profile} /></Popover>;
        })}
      </span>
      {collapsed ? <Popover triggerMode="hover" trigger={<button type="button" className="af-commit-card__author">
        {t("diff.authorCount", { count: namedAuthors.length })}
      </button>} ariaLabel={t("diff.authors")}>
        <ul className="af-commit-detail-header__author-list">{namedAuthors.map((author, index) => <li key={index}>{author.name}</li>)}</ul>
      </Popover> : <span>{authorParts.map((part, index) => {
        if (part.type === "literal") return part.value;
        const { name, onClick, profile } = namedAuthors[authorIndex++];
        if (!onClick && !profile) return <span key={index}>{name}</span>;
        const trigger = <button type="button" className="af-commit-card__author" onClick={onClick}>{name}</button>;
        return profile ? <Popover key={index} triggerMode="hover" trigger={trigger}
          ariaLabel={t("repositories:browser.profileCardAria", { name })}><ProfileCard {...profile} /></Popover>
          : <span key={index}>{trigger}</span>;
      })}</span>}
    </span>}
    <time dateTime={authoredAt} title={authoredTitle}>{authoredLabel}</time>
  </span>;
}
