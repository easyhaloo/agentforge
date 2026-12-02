import { type OcticonName } from "../shared/ui/components/Octicon";
import { flatPaths, orgPath, repositorySections, type OrgSection } from "../shared/routing";

/**
 * Shared page metadata for the sidebar, the command palette and the Topbar.
 * Mock pages carry a flat `path`; pages backed by the real API carry an `orgPath` that is
 * completed with an organization handle (see shared/routing). Standalone authentication routes
 * are linked from the auth pages and are outside workspace navigation.
 */
export type NavigationItem = {
  label: string;
  icon: OcticonName;
  group: string;
} & ({ path: string } | { orgPath: (handle: string) => string });

const inOrganization = (section: OrgSection) => (handle: string) => orgPath(handle, section);

export const navigationItems: readonly NavigationItem[] = [
  { group: "WORKSPACE", label: "Overview", icon: "dashboard", path: flatPaths.overview },
  { group: "WORKSPACE", label: "Projects", icon: "table", orgPath: inOrganization("projects") },
  { group: "WORKSPACE", label: "Repositories", icon: "code", orgPath: inOrganization("repositories") },
  { group: "WORKSPACE", label: "Issues", icon: "issue-opened", orgPath: inOrganization("issues") },
  { group: "WORKSPACE", label: "Inbox", icon: "bell", orgPath: inOrganization("notifications") },
  { group: "WORKSPACE", label: "Changesets", icon: "git-commit", orgPath: inOrganization("changesets") },
  { group: "WORKSPACE", label: "Workspaces", icon: "terminal", path: flatPaths.workspaces },
  { group: "COORDINATION", label: "Trails", icon: "workflow", orgPath: inOrganization("trails") },
  { group: "COORDINATION", label: "Review", icon: "git-pull-request", orgPath: inOrganization("review") },
  { group: "COORDINATION", label: "Eval", icon: "check-circle", orgPath: inOrganization("eval") },
  { group: "INTELLIGENCE", label: "Memory", icon: "ai-model", path: flatPaths.memory },
  { group: "INTELLIGENCE", label: "CI / CD", icon: "zap", orgPath: inOrganization("pipelines") },
  { group: "DEVELOPER", label: "WebIDE", icon: "code", orgPath: inOrganization("webide") },
  { group: "DEVELOPER", label: "UI Components", icon: "table", path: flatPaths.uiComponents },
  { group: "CONTROL PLANE", label: "Organization", icon: "people", orgPath: inOrganization("settings") },
  { group: "CONTROL PLANE", label: "Security", icon: "shield-check", path: flatPaths.security },
  { group: "CONTROL PLANE", label: "Governance", icon: "lock", path: flatPaths.governance },
  { group: "CONTROL PLANE", label: "Cost & Usage", icon: "arrow-switch", path: flatPaths.usage },
  { group: "CONTROL PLANE", label: "Settings", icon: "gear", path: flatPaths.settings },
];

/** Sidebar sections, with settings links reserved for the user menu. */
const sidebarItems = navigationItems.filter((item) => item.label !== "Organization" && item.label !== "Settings");
export const navigationGroups = [...new Set(sidebarItems.map((item) => item.group))]
  .map((label) => ({ label, items: sidebarItems.filter((item) => item.group === label) }));

/** The URL of an item; `handle` only matters for organization-scoped items. */
export function itemHref(item: NavigationItem, handle: string): string {
  return "orgPath" in item ? item.orgPath(handle) : item.path;
}

/** Repository subpages, including source-control settings such as Rulesets, activate their owning top-level tab. */
export function repositorySectionForPath(pathname: string | undefined) {
  const segment = pathname?.match(/^\/orgs\/[^/]+\/repositories\/[^/]+\/[^/]+\/([^/]+)/i)?.[1].toLowerCase();
  return repositorySections.find(section => section === segment);
}

/** Every leaf route in app/routes.tsx declares `handle: { label }`; the root layout reads it with useMatches(). */
export type RouteHandle = { label: string };

export function routeLabel(handle: unknown): string {
  return typeof handle === "object" && handle !== null && "label" in handle && typeof handle.label === "string" ? handle.label : "";
}

/** The item for the page being shown; pages that are not in the sidebar (not found) have none. */
export const navigationItemFor = (label: string) => navigationItems.find((item) => item.label === label);
