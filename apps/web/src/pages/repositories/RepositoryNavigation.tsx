import { useTranslation } from "react-i18next";
import { NavLink } from "react-router-dom";
import type { OrganizationSummary } from "../../shared/api/identity";
import { repositoryPath, repositorySections } from "../../shared/routing";
import { Octicon } from "../../shared/ui";
import { canManageRepository } from "./repositoryPermissions";

const sectionIcons = {
  issues: "issue-opened",
  pulls: "git-pull-request",
  actions: "triangle-circle",
  projects: "table",
  settings: "gear",
} as const;

type Props = { organization: OrganizationSummary; handle: string; repository: string; issuesDisabled: boolean };

export function RepositoryNavigation({ organization, handle, repository, issuesDisabled }: Props) {
  const { t } = useTranslation(["repositories", "navigation"]);
  return <nav className="repo-section-nav" aria-label={t("repositories:browser.sections")}>
    <NavLink to={repositoryPath(handle, repository)} end><Octicon name="code"/>{t("repositories:browser.code")}</NavLink>
    {repositorySections.filter(section => (section !== "settings" || canManageRepository(organization)) && (section !== "issues" || !issuesDisabled)).map(section => {
      return <NavLink key={section} to={repositoryPath(handle, repository, section)} end={section === "actions"}>
        <Octicon name={sectionIcons[section]}/>{section === "projects" ? t("navigation:routes.projects") : t(`repositories:sections.${section}`)}
      </NavLink>;
    })}
  </nav>;
}
