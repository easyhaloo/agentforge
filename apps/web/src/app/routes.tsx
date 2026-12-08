import type { ReactElement } from "react";
import { Navigate, type RouteObject } from "react-router-dom";
import { UIShowcasePage } from "../pages/ui-showcase";
import {
  ProfileSettingsPage,
  SavedRepliesSettingsPage,
  AccountSettingsPage,
  AppearanceSettingsPage,
  NotificationsSettingsPage,
  AuthenticationSettingsPage,
  KeysSettingsPage,
  SessionsSettingsPage,
  AgentSettingsPage,
  MyOrganizationsSettingsPage,
} from "../pages/settings";
import { authPagePaths, repositorySections, repositorySettingsSections, pullRequestTabs, type ChangesetTab, type PullRequestTab } from "../shared/routing";
import App from "./App";
import type { RouteHandle } from "./navigation";
import { OrganizationGate } from "./OrganizationGate";
import { FocusedLayout } from "./layouts/FocusedLayout";
import { AdminIdentityPage } from "../pages/organization/settings/AdminIdentityPage";
import { ChangesetCreateRoute, ChangesetDetailRoute, ChangesetsRoute, ForgotPasswordRoute, LoginRoute, RegisterRoute, NotFound, NotificationsRoute, OrganizationIssuesRoute, OrganizationRoute, OrganizationGeneralSettingsRoute, OrganizationAuditSettingsRoute, OverviewRoute, PageError, PipelineEditorRoute, PipelineRunRoute, PipelinesRoute, PullRequestCompareRoute, PullRequestDetailRoute, PullRequestListRoute, ProjectsRedirect, ProjectsRoute, RepositoriesRoute, RepositoryCreateRoute, RepositoryDetailRoute, IssueDetailRoute, IssueCreateRoute, WebIDERoute, WorkspaceEditorRoute, ResourceRoute, RootError, SettingsRoute, ReviewRoute, EvalRoute, TrailsRoute } from "./RouteElements";

/**
 * The only place that knows the whole URL tree (see ADR-008). Every leaf declares its label in `handle`;
 * it must equal the matching item in navigation.ts (routes.test.ts enforces this).
 * `/api/*` and `/auth/*` are backend paths on the same origin and are deliberately not routes.
 * Mock pages are flat; pages backed by the real API live under `orgs/:org` behind an OrganizationGate.
 * Every page sits under a pathless layout route that carries the errorElement, so a failing page replaces only the
 * page area and the shell stays; the root route has a minimal fallback for errors thrown by the layout itself.
 */
const routeHandle = (label: string): RouteHandle => ({ label });
const resource = (path: string, label: string): RouteObject => ({ path, handle: routeHandle(label), element: <ResourceRoute label={label} /> });
const organizationPage = (section: string, label: string, element: ReactElement): RouteObject => ({ path: `orgs/:org/${section}`, handle: routeHandle(label), element });
/** Each part of a changeset is its own route, so every step of the lifecycle is linkable. */
const changesetDetail = (tab: ChangesetTab): RouteObject => ({
  path: tab === "overview" ? "orgs/:org/changesets/:id" : `orgs/:org/changesets/:id/${tab}`,
  handle: routeHandle("Changeset"),
  element: <ChangesetDetailRoute tab={tab} />,
});

/** Pull request tabs follow the GitHub pattern: conversation is the default. */
const pullRequestDetail = (tab: PullRequestTab): RouteObject => ({
  path: tab === "conversation" ? "orgs/:org/repositories/:owner/:repo/pulls/:id" : `orgs/:org/repositories/:owner/:repo/pulls/:id/${tab}`,
  handle: routeHandle("Pull request"),
  element: <PullRequestDetailRoute tab={tab} />,
});

export const routes: RouteObject[] = [
  // Standalone authentication routes, outside App and workspace navigation.
  {
    path: authPagePaths.login,
    element: <LoginRoute />,
    errorElement: <RootError />,
  },
  {
    path: authPagePaths.register,
    element: <RegisterRoute />,
    errorElement: <RootError />,
  },
  {
    path: authPagePaths.forgotPassword,
    element: <ForgotPasswordRoute />,
    errorElement: <RootError />,
  },

  // Settings - Focused layout (independent page with its own navigation)
  {
    path: "/settings",
    element: <FocusedLayout />,
    errorElement: <RootError />,
    children: [
      {
        errorElement: <PageError />,
        children: [
          {
            element: <SettingsRoute />,
            children: [
              { index: true, handle: routeHandle("Settings"), element: <Navigate to="/settings/profile" replace /> },
              { path: "saved-replies", handle: routeHandle("Saved replies"), element: <SavedRepliesSettingsPage /> },
              { path: "profile", handle: routeHandle("Public profile"), element: <ProfileSettingsPage /> },
              { path: "account", handle: routeHandle("Account"), element: <AccountSettingsPage /> },
              { path: "appearance", handle: routeHandle("Appearance"), element: <AppearanceSettingsPage /> },
              { path: "notifications", handle: routeHandle("Notifications"), element: <NotificationsSettingsPage /> },
              { path: "authentication", handle: routeHandle("Password and authentication"), element: <AuthenticationSettingsPage /> },
              { path: "keys", handle: routeHandle("SSH and GPG keys"), element: <KeysSettingsPage /> },
              { path: "sessions", handle: routeHandle("Sessions"), element: <SessionsSettingsPage /> },
              { path: "agents", handle: routeHandle("Agent Interactions"), element: <AgentSettingsPage /> },
              { path: "organizations", handle: routeHandle("Organizations"), element: <MyOrganizationsSettingsPage /> },
            ],
          },
        ],
      },
    ],
  },

  {
    element: <FocusedLayout fullscreen />,
    errorElement: <RootError />,
    children: [{ element: <OrganizationGate variant="pipelines" />, errorElement: <PageError />,
      children: [
        organizationPage("pipelines/:id/edit", "CI / CD", <PipelineEditorRoute />),
        organizationPage("pipeline-runs/:runId", "CI / CD", <PipelineRunRoute />),
      ] }],
  },

  // All other routes - WITH shell (main workspace layout)
  {
    path: "/",
    element: <App />,
    errorElement: <RootError />,
    children: [
      {
        errorElement: <PageError />,
        children: [
          { index: true, handle: routeHandle("Overview"), element: <OverviewRoute /> },
          { path: "projects", handle: routeHandle("Projects"), element: <ProjectsRedirect /> },
          resource("workspaces", "Workspaces"),
          resource("memory", "Memory"),
          {
            element: <OrganizationGate variant="projects" />,
            children: [
              organizationPage("projects", "Projects", <ProjectsRoute page="list" />),
              organizationPage("projects/new", "Projects", <ProjectsRoute page="create" />),
              organizationPage("projects/:number", "Projects", <ProjectsRoute page="detail" />),
            ],
          },
          {
            element: <OrganizationGate variant="repositories" />,
            children: [
              organizationPage("issues", "Issues", <OrganizationIssuesRoute />),
              organizationPage("notifications", "Inbox", <NotificationsRoute />),
              organizationPage("repositories", "Repositories", <RepositoriesRoute />),
              organizationPage("repositories/new", "Repositories", <RepositoryCreateRoute />),
              organizationPage("repositories/:owner/:repo", "Repository", <RepositoryDetailRoute />),
              ...repositorySections.filter(section => section === "issues" || section === "actions" || section === "projects").map(section =>
                organizationPage(`repositories/:owner/:repo/${section}`, "Repository", <RepositoryDetailRoute section={section} />)),
              // Settings panels share the repository shell and its top-level Settings tab.
              ...repositorySettingsSections.map(section =>
                organizationPage(`repositories/:owner/:repo/settings${section === "general" ? "" : `/${section}`}`, "Repository", <RepositoryDetailRoute settingsSection={section} />)),
              organizationPage("repositories/:owner/:repo/branches", "Repository", <Navigate to="../settings/branches" relative="path" replace />),
              organizationPage("repositories/:owner/:repo/issues/new/choose", "New Issue", <IssueCreateRoute chooseTemplate />),
              organizationPage("repositories/:owner/:repo/issues/new", "New Issue", <IssueCreateRoute />),
              organizationPage("repositories/:owner/:repo/issues/:number", "Issue", <IssueDetailRoute />),
              { path: "orgs/:org/repositories/:owner/:repo/pulls", handle: routeHandle("Pull requests"), element: <PullRequestListRoute /> },
              { path: "orgs/:org/repositories/:owner/:repo/pulls/new", handle: routeHandle("Compare and create pull request"), element: <PullRequestCompareRoute /> },
              ...pullRequestTabs.map(tab => pullRequestDetail(tab)),
              {
                path: "orgs/:org/repositories/:repositorySlug",
                handle: routeHandle("Repository"),
                element: <RepositoryDetailRoute />,
              },
              {
                path: "orgs/:org/webide/:owner/:repo",
                handle: routeHandle("WebIDE"),
                element: <WorkspaceEditorRoute />,
              },
            ],
          },
          { element: <OrganizationGate variant="pipelines" />, children: [organizationPage("pipelines", "CI / CD", <PipelinesRoute />)] },
          resource("security", "Security"),
          resource("governance", "Governance"),
          resource("usage", "Cost & Usage"),
          { path: "dev/ui", handle: routeHandle("UI Components"), element: <UIShowcasePage /> },
          { path: "admin/identity", handle: routeHandle("Identity provider"), element: <AdminIdentityPage /> },
          {
            element: <OrganizationGate variant="changesets" />,
            children: [
              organizationPage("changesets", "Changesets", <ChangesetsRoute />),
              organizationPage("changesets/new", "New changeset", <ChangesetCreateRoute />),
              changesetDetail("overview"),
              changesetDetail("revisions"),
              changesetDetail("evaluation"),
              changesetDetail("review"),
              changesetDetail("files"),
              changesetDetail("merge"),
              organizationPage("webide", "WebIDE", <WebIDERoute />),
              organizationPage("trails", "Trails", <TrailsRoute />),
              organizationPage("review", "Review", <ReviewRoute />),
              organizationPage("eval", "Eval", <EvalRoute />),
            ],
          },
          {
            element: <OrganizationGate variant="organization" />,
            children: [
              organizationPage("settings", "Organization", <OrganizationRoute />),
              organizationPage("settings/general", "Organization", <OrganizationGeneralSettingsRoute />),
              organizationPage("settings/members", "Organization", <Navigate to="../settings" relative="path" replace />),
              organizationPage("settings/audit", "Organization", <OrganizationAuditSettingsRoute />),
            ],
          },
          { path: "*", handle: routeHandle("Page not found"), element: <NotFound /> },
        ],
      },
    ],
  },
];
