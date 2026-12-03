import { expect, test, type Page } from "@playwright/test";
import { demoOrganization, installApiMocks, storedChangeset } from "./support/api-mocks";
import { selectOption } from "./support/select-option";

const repository = "easyhaloo/agentforge";
const pullID = "CS-native-pr";
const pullPath = `/orgs/demo/repositories/${repository}/pulls/${pullID}`;
const api = "/api/v1/organizations/org-demo";
const project = { id: "project-1", number: 1, name: "Release backlog", layout: "table", version: 1 };
const projectItem = {
  id: "project-item-1", title: "Update release notes", kind: "pull_request", source_id: pullID,
  repository, status: "todo", archived: false, version: 3,
};

async function mockPullProjects(page: Page, role: "owner" | "admin" | "member" | "viewer", initialItem?: typeof projectItem) {
  let item = initialItem;
  await installApiMocks(page, { organizations: [{ ...demoOrganization, role }] });
  const pull = storedChangeset(pullID, projectItem.title, repository);
  await page.route(`**${api}/changesets/${pullID}`, route => route.fulfill({ json: {
    ...pull, changeset: { ...pull.changeset, pull_request: { base_branch: "main", source_branch: "docs", comments: [] } },
  } }));
  await page.route(`**${api}/issue-projects`, route => route.fulfill({ json: { items: [project] } }));
  await page.route(/\/issue-projects\/1\/items(?:\?archived=true)?$/, route => {
    if (route.request().method() === "POST") {
      expect(route.request().postDataJSON()).toEqual({ kind: "pull_request", repository, source_id: pullID });
      item = projectItem;
      return route.fulfill({ status: 201, json: projectItem });
    }
    const archived = new URL(route.request().url()).searchParams.has("archived");
    const items = archived ? [] : [
      { ...projectItem, id: "other-source", source_id: "CS-other-pr" },
      { ...projectItem, id: "other-repo", repository: "other/repo" },
    ];
    if (item && item.archived === archived) items.push(item);
    return route.fulfill({ json: { items } });
  });
  await page.route(`**${api}/issue-projects/1/items/${projectItem.id}?*`, route => {
    expect(route.request().method()).toBe("DELETE");
    expect(new URL(route.request().url()).searchParams.get("version")).toBe(String(projectItem.version));
    item = undefined;
    return route.fulfill({ status: 204 });
  });
}

test("members can associate and remove the native PR from a project", async ({ page }) => {
  await mockPullProjects(page, "member");
  await page.goto(pullPath);
  const projects = page.getByRole("region", { name: "Projects", exact: true });
  await expect(projects.getByText("No linked projects")).toBeVisible();
  await selectOption(page, projects.getByRole("combobox", { name: "Choose a project" }), project.name);
  await projects.getByRole("button", { name: "Add", exact: true }).click();
  await expect(projects.getByRole("link", { name: project.name })).toHaveAttribute("href", "/orgs/demo/projects/1");
  await page.reload();
  await projects.getByRole("button", { name: `Remove from ${project.name}` }).click();
  await expect(projects.getByText("No linked projects")).toBeVisible();
});

test("viewers see PR project links without controls to change them", async ({ page }, testInfo) => {
  await mockPullProjects(page, "viewer", projectItem);
  await page.goto(pullPath);
  const branches = page.getByRole("group", { name: "Target branch ← Source branch" });
  await expect(branches.getByRole("link", { name: "main" })).toBeVisible();
  await expect(branches.getByRole("button", { name: "Copy branch name" })).toBeVisible();
  await expect(branches.getByRole("button", { name: "Switch branches" })).toHaveCount(0);
  await expect(branches.getByRole("button", { name: "Update source branch" })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("branch-read-only.png"), animations: "disabled" });
  const projects = page.getByRole("region", { name: "Projects", exact: true });
  await expect(projects.getByRole("link", { name: project.name })).toBeVisible();
  await expect(projects.getByRole("combobox")).toHaveCount(0);
  await expect(projects.getByRole("button")).toHaveCount(0);
});

test("admins can remove an archived association without adding a duplicate", async ({ page }) => {
  await mockPullProjects(page, "admin", { ...projectItem, archived: true });
  await page.goto(pullPath);
  const projects = page.getByRole("region", { name: "Projects", exact: true });
  await expect(projects.getByRole("link", { name: project.name })).toBeVisible();
  await expect(projects.getByText("Archived", { exact: true })).toBeVisible();
  await expect(projects.getByRole("combobox")).toHaveCount(0);
  await projects.getByRole("button", { name: `Remove from ${project.name}` }).click();
  await expect(projects.getByText("No linked projects")).toBeVisible();
});

test("switches the target branch and exposes source branch actions", async ({ page, context }, testInfo) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await mockPullProjects(page, "owner");
  const source = "feat/github-pagination-and-adaptive-ui";
  const pull = storedChangeset(pullID, projectItem.title, repository, "evaluation_required");
  const revision = { id: "rev-1", ref: source, commit_sha: "head-sha", base_sha: "main-sha", created_at: pull.created_at };
  let record = { ...pull, changeset: { ...pull.changeset, revisions: [revision],
    pull_request: { base_branch: "main", source_branch: source, comments: [] } } };
  let canUpdate = true;
  const apiPull = `**${api}/changesets/${pullID}`;
  await page.route(apiPull, route => route.fulfill({ json: record }));
  await page.route(`${apiPull}/comparison`, route => route.fulfill({ json: {
    repository, base_sha: record.changeset.revisions.at(-1)?.base_sha, head_sha: revision.commit_sha, patch: "", commits: [], commits_truncated: false,
  } }));
  await page.route(`${apiPull}/pull-request/required-workflows`, route => route.fulfill({ json: {
    revision_id: record.changeset.revisions.at(-1)?.id, checks: [], runs: [],
    branch_update: canUpdate ? { base_sha: "main-tip", methods: ["merge"], signoff_required: true } : undefined,
  } }));
  await page.route(`**${api}/repositories/${repository}/refs`, route => route.fulfill({ json: {
    default_branch: "main", items: ["main", "release", "feat/release-notes", source].map(name => ({ name, kind: "branch", sha: `${name}-sha` })),
  } }));
  await page.route(`${apiPull}/pull-request/base`, route => {
    expect(route.request().method()).toBe("PATCH");
    expect(route.request().postDataJSON()).toEqual({ base_branch: "release", version: 1 });
    record = { ...record, version: 2, changeset: { ...record.changeset,
      revisions: [revision, { ...revision, id: "rev-2", base_sha: "release-sha" }],
      pull_request: { ...record.changeset.pull_request, base_branch: "release" },
    } };
    canUpdate = false;
    return route.fulfill({ json: record });
  });

  await page.goto(pullPath);
  const branches = page.getByRole("group", { name: "Target branch ← Source branch" });
  await expect(branches.getByRole("link", { name: source })).toHaveAttribute("href", `${pullPath.split("/pulls/")[0]}?ref=feat%2Fgithub-pagination-and-adaptive-ui`);
  await branches.getByRole("link", { name: "main" }).hover();
  const tooltip = page.getByRole("tooltip");
  await expect(tooltip).toHaveText(`${repository}:main`);
  await expect(tooltip).toHaveCSS("background-color", "rgb(37, 41, 46)");
  await page.screenshot({ path: testInfo.outputPath("branch-tooltip.png"), animations: "disabled" });
  await branches.getByRole("button", { name: "Copy branch name" }).click();
  await expect(branches.getByRole("status")).toHaveText("Branch name copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(source);

  const update = branches.getByRole("button", { name: "Update source branch" });
  await expect(update).toBeEnabled();
  await update.hover();
  await expect(page.getByRole("tooltip", { name: "Update branch" })).toHaveText("Update branch");
  await page.screenshot({ path: testInfo.outputPath("branch-update.png"), animations: "disabled" });
  await update.click();
  await expect(page.getByRole("checkbox", { name: /Developer Certificate of Origin/ })).toBeFocused();
  await expect(page.getByRole("button", { name: "Update branch", exact: true })).toBeDisabled();

  const switcher = branches.getByRole("button", { name: "Switch branches" });
  const picker = page.getByRole("dialog", { name: "Switch branches" });
  const search = picker.getByRole("searchbox");
  await switcher.press("Enter");
  await expect(search).toBeFocused();
  await expect(picker.getByRole("button", { name: "main Default" })).toHaveAttribute("aria-current", "true");
  await expect(picker.getByRole("button", { name: source })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("branch-switcher.png"), animations: "disabled" });
  await search.press("Escape");
  await expect(switcher).toBeFocused();
  await expect(picker).toHaveCount(0);

  await page.setViewportSize({ width: 320, height: 844 });
  await switcher.click();
  await search.fill("missing");
  await expect(picker.getByRole("status")).toHaveText("No matching branches.");
  await search.fill("release");
  await expect(picker.getByRole("button", { name: "release", exact: true })).toBeVisible();
  const bounds = (await picker.boundingBox())!;
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(320);
  await page.screenshot({ path: testInfo.outputPath("branch-switcher-narrow.png"), animations: "disabled" });
  await picker.getByRole("button", { name: "release", exact: true }).click();
  await expect(branches.getByRole("link", { name: "release" })).toBeVisible();
  await expect(update).toBeDisabled();
  await update.hover();
  await expect(page.getByRole("tooltip")).toHaveText("Branch update unavailable");
  await page.screenshot({ path: testInfo.outputPath("branch-update-unavailable.png"), animations: "disabled" });
});
