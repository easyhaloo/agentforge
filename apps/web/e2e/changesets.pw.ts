import { expect, test, type Locator, type Page, type Route } from "@playwright/test";
import { themeColor } from "./support/theme-color";
import type { StoredChangeset } from "../src/shared/api/identity";
import { demoOrganization, installApiMocks, now, storedChangeset } from "./support/api-mocks";

test.beforeEach(async ({ page }) => {
  await installApiMocks(page, { includeRedesignedPull: true });
});

const changeset = "/orgs/demo/changesets/CS-E2E-01";
const pull = "/orgs/demo/repositories/easyhaloo/agentforge/pulls/PR-E2E-05";
const screenshotDir = "../../docs/testing/screenshots/changeset-redesign";

async function capture(page: Page, name: string) {
  const mode = process.env.CHANGESET_SCREENSHOTS;
  if (mode === "1" || (mode === "create" && name.startsWith("remediation-create-"))) {
    await page.screenshot({ path: `${screenshotDir}/${name}.png`, fullPage: true, animations: "disabled" });
  }
}

async function selectOption(page: Page, picker: Locator, name: string) {
  await picker.click();
  await page.getByRole("option", { name, exact: true }).click();
}

/** The query strings of the changeset list requests the page sent. */
const listSearches = (page: Page) => {
  const searches: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname.endsWith("/changesets") && request.method() === "GET") searches.push(url.search);
  });
  return searches;
};

test("the changeset list keeps its filters in the URL and shows the rows the server sends", async ({ page }) => {
  const searches = listSearches(page);

  await page.goto("/orgs/demo/changesets?q=baseline");
  await expect(page.getByRole("cell").getByText("Browser test baseline")).toBeVisible();
  await expect(page.getByRole("cell").getByText("Unrelated change")).toHaveCount(0);
  expect(searches.at(-1)).toContain("q=baseline");
  expect(page.url()).toContain("q=baseline");
});

test("the search term is applied when the search settles, not on every keystroke", async ({ page }) => {
  const searches = listSearches(page);
  await page.goto("/orgs/demo/changesets");
  await expect(page.getByRole("cell").getByText("Browser test baseline")).toBeVisible();
  const before = searches.length;

  await page.getByPlaceholder("Search ID, title or repository").pressSequentially("ba", { delay: 20 });
  await page.waitForTimeout(800);

  expect(searches.length - before).toBe(1);
  expect(searches.at(-1)).toContain("q=ba");
});

test("the list asks the server for one page at a time", async ({ page }) => {
  const searches = listSearches(page);

  await page.goto("/orgs/demo/changesets?limit=1&offset=1");

  await expect(page.getByRole("cell").getByText("Unrelated change")).toBeVisible();
  await expect(page.getByRole("cell").getByText("Browser test baseline")).toHaveCount(0);
  expect(searches.at(-1)).toContain("limit=1");
  expect(searches.at(-1)).toContain("offset=1");
  const pager = page.getByRole("navigation", { name: "Pagination" });
  await expect(pager.getByRole("button", { name: "Page 2", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(pager.getByRole("button", { name: "Page 4", exact: true })).toBeVisible();
});

test("a page the server sends no row for says the filters matched nothing", async ({ page }) => {
  await page.goto("/orgs/demo/changesets?status=merged");

  await expect(page.getByText("No changesets match the filters.")).toBeVisible();
});

test("a changeset has its own detail page", async ({ page }) => {
  await page.goto("/orgs/demo/changesets");
  await page.getByRole("cell").getByText("Browser test baseline").click();

  await expect(page).toHaveURL(/\/orgs\/demo\/changesets\/CS-E2E-01$/);
  await expect(page.getByRole("heading", { name: "Browser test baseline" })).toBeVisible();
  // The list is not rendered next to it.
  await expect(page.getByRole("cell")).toHaveCount(0);
});

test("the detail page offers the files of the changeset in the WebIDE", async ({ page }) => {
  await page.goto("/orgs/demo/changesets/CS-E2E-01");

  // The entry point is a link: a button would render, but it would not navigate.
  const entry = page.getByRole("link", { name: "View files in WebIDE" });
  await expect(entry).toBeVisible();
  await entry.click();

  await expect(page).toHaveURL(/\/orgs\/demo\/webide/);
  const query = new URL(page.url()).searchParams;
  expect(query.get("repository")).toBe("easyhaloo/agentforge");
  expect(query.get("commit")).toBe("sha-main");
  expect(query.get("changeset")).toBe("CS-E2E-01");
});

test("the audit trail shows the operations in words, not as the server's codes", async ({ page }) => {
  await page.goto("/orgs/demo/changesets/CS-E2E-04");
  await expect(page.getByText("Changeset created")).toBeVisible();
  await expect(page.getByText("Review decided \u00b7 Approved")).toBeVisible();
  // The server's own codes never reach the reader.
  await expect(page.getByText("review.decided")).toHaveCount(0);
});

test("every part of a changeset is a route with its own panel", async ({ page }) => {
  const tabs = page.getByRole("navigation", { name: "Changeset sections" });

  await page.goto("/orgs/demo/changesets/CS-E2E-01/review");
  await expect(tabs.getByRole("link", { name: "Review" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("button", { name: "Assign review" })).toBeVisible();

  await page.goto("/orgs/demo/changesets/CS-E2E-01/merge");
  await expect(tabs.getByRole("link", { name: "Merge" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("Merge target")).toBeVisible();
});

test("the detail page resolves a Git revision from the branch and tag picker", async ({ page }) => {
  await page.goto("/orgs/demo/changesets/CS-E2E-01/revisions");
  const picker = page.getByRole("combobox", { name: "Branch or tag" });
  await picker.press("Enter");
  await expect(page.getByRole("option", { name: "Branch · main" })).toBeVisible();
  await capture(page, "03-revision-picker");
  await page.keyboard.press("Escape");
  await expect(picker).toBeFocused();
  await selectOption(page, picker, "Tag · v0.1.0");
  const sent = page.waitForRequest((request) => request.url().endsWith("/changesets/CS-E2E-01/revisions") && request.method() === "POST");

  await page.getByRole("button", { name: "Add revision" }).click();

  expect((await sent).postDataJSON()).toEqual({ ref: "refs/tags/v0.1.0" });
  await expect(page.getByText("Evaluation pending")).toBeVisible();
});

test("the detail page runs the trusted evaluation", async ({ page }) => {
  await page.goto("/orgs/demo/changesets/CS-E2E-01/evaluation");
  const sent = page.waitForRequest((request) => request.url().endsWith("/changesets/CS-E2E-01/evaluations") && request.method() === "POST");

  await page.getByRole("button", { name: "Run evaluation" }).click();

  await sent;
  await expect(page.getByText("Review required")).toBeVisible();
});

test("the detail page assigns a review", async ({ page }) => {
  await page.goto("/orgs/demo/changesets/CS-E2E-01/review");
  const picker = page.getByRole("combobox", { name: "Organization member" });
  await picker.click();
  await expect(page.getByRole("option", { name: "Alex Developer" })).toBeVisible();
  await capture(page, "04-reviewer-picker");
  await page.getByRole("option", { name: "Alex Developer" }).click();
  await expect(picker).toBeFocused();
  const sent = page.waitForRequest((request) => request.url().endsWith("/changesets/CS-E2E-01/reviews") && request.method() === "POST");

  await page.getByRole("button", { name: "Assign review" }).click();

  expect((await sent).postDataJSON()).toEqual({ reviewer_id: "user-member", comment: "" });
  await expect(page.getByText("Assigned to Alex Developer")).toBeVisible();
});

test("the detail page decides the review assigned to the signed-in user", async ({ page }) => {
  await page.goto("/orgs/demo/changesets/CS-E2E-01/review");
  const sent = page.waitForRequest((request) => request.url().includes("/changesets/CS-E2E-01/reviews/rev-review-1/decision") && request.method() === "POST");

  await page.getByRole("button", { name: "Approve" }).click();

  expect((await sent).postDataJSON()).toEqual({ approved: true, comment: "" });
  await expect(page.getByText("Ready to merge")).toBeVisible();
});

test("the detail page merges the changeset", async ({ page }) => {
  await page.goto("/orgs/demo/changesets/CS-E2E-04/merge");
  await page.getByPlaceholder("main").fill("release");
  const sent = page.waitForRequest((request) => request.url().endsWith("/changesets/CS-E2E-04/merge") && request.method() === "POST");

  await page.getByRole("button", { name: "Merge changeset" }).click();

  expect((await sent).postDataJSON()).toEqual({ target_ref: "release" });
  await expect(page.getByText(/Merged as/)).toBeVisible();
});

test("a changeset that is ready to merge cannot be sent back for review, and says why", async ({ page }) => {
  await page.goto("/orgs/demo/changesets/CS-E2E-04/review");

  await expect(page.getByRole("button", { name: "Assign review" })).toBeDisabled();
  await expect(page.getByText("The current revision already has an approved review.")).toBeVisible();
});

test("kind and closed status are server filters and a PR row opens the repository PR", async ({ page }) => {
  const searches = listSearches(page);
  await page.goto("/orgs/demo/changesets");
  const row = page.getByRole("row").filter({ hasText: "Preserve revision review history" });
  await expect(row.getByText("PR", { exact: true })).toBeVisible();
  await expect(row.getByText("feature/revision-history → main")).toBeVisible();
  await capture(page, "01-changesets-list");
  await page.getByRole("button", { name: "Filter by type" }).click();
  await page.getByRole("dialog", { name: "Filter by type" }).getByRole("button", { name: "PR", exact: true }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe("kind:pr");
  await expect(page.getByRole("cell", { name: /Browser test baseline/ })).toHaveCount(0);
  await expect(row).toBeVisible();
  expect(searches.at(-1)).toContain("kind=pr");
  await page.getByRole("button", { name: "Filter by status" }).click();
  await page.getByRole("dialog", { name: "Filter by status" }).getByRole("button", { name: "Closed", exact: true }).click();
  await expect(page.getByText("No changesets match the filters.")).toBeVisible();
  expect(searches.at(-1)).toContain("status=closed");
  await page.goBack();
  await row.getByRole("cell", { name: "In review" }).click();
  await expect(page).toHaveURL(pull);
  await expect(page.getByRole("heading", { name: "Preserve revision review history" })).toBeVisible();
});

const listPath = "/orgs/demo/changesets";
const createPath = `${listPath}/new`;
const repositoryRefs = "**/api/v1/organizations/org-demo/repositories/easyhaloo/agentforge/refs";
const changesetEndpoint = /\/api\/v1\/organizations\/org-demo\/changesets(?:\?.*)?$/;

const createForm = (page: Page, name = "New changeset") => page.getByRole("form", { name, exact: true });
const openChangeset = (page: Page, name = "New changeset") => page.getByRole("button", { name, exact: true }).click();
const submitChangeset = (page: Page) => createForm(page).locator('button[type="submit"]');

async function expectPageToFit(page: Page) {
  const width = page.viewportSize()!.width;
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
}

const releaseTarget = { repository: "easyhaloo/agentforge", base_branch: "main", source_branch: "release", expected_head_sha: "b".repeat(40) };

async function mockReleaseComparison(page: Page) {
  const patch = "diff --git a/README.md b/README.md\n--- a/README.md\n+++ b/README.md\n@@ -1 +1 @@\n-Run the smoke test manually.\n+Run the release smoke test before deploying.\n";
  await page.route("**/repositories/easyhaloo/agentforge/compare?**", route => {
    const query = new URL(route.request().url()).searchParams;
    expect(query.get("base")).toBe("refs/heads/main");
    if (query.get("head") === query.get("base")) return route.fulfill({ json: {
      repository: releaseTarget.repository, base_sha: "a".repeat(40), head_sha: "a".repeat(40), patch: "", commits: [], commits_truncated: false,
    } });
    expect(query.get("head")).toBe("refs/heads/release");
    expect(query.get("include_commits")).toBe("true");
    return route.fulfill({ json: { repository: "easyhaloo/agentforge", base_sha: "a".repeat(40), head_sha: "b".repeat(40), patch, commits: ["Document release checks", "Add smoke test"].map((subject, i) => ({ subject, author: "Taylor Owner", authored_at: now, parents: ["a".repeat(40)], sha: (i ? "c" : "b").repeat(40) })), commits_truncated: false } });
  });
}

test("URL context previews the diff and submits the suggested title, description and draft mode", async ({ page }) => {
  await mockReleaseComparison(page);
  await page.route("**/api/v1/organizations/org-demo/repositories", route => route.fulfill({ json: { items: [
    { slug: "demo/other", default_branch: "trunk" }, { slug: "easyhaloo/agentforge", default_branch: "main" },
  ] } }));
  await page.goto(`${createPath}?repository=easyhaloo%2Fagentforge&branch=release`);
  await expect(page.getByRole("button", { name: /^Repository\b/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Source branch/ })).toContainText("release");
  await expect(page.getByRole("status").filter({ hasText: "Able to create" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Commits 2", exact: true })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "Files changed 1", exact: true }).click();
  await expect(page.getByRole("tabpanel")).toContainText("Run the release smoke test before deploying.");
  await expect(createForm(page)).toBeHidden();
  await openChangeset(page);
  await expect(page.getByRole("textbox", { name: "Add a title", exact: true })).toHaveValue("Document release checks");
  const description = "Release preparation\nVerify the smoke test.";
  await page.getByRole("textbox", { name: "Add a description" }).fill(description);
  const mode = page.getByRole("button", { name: "Choose creation mode" });
  await mode.press("ArrowDown");
  const ready = page.getByRole("menuitemradio", { name: "New changeset" });
  await expect(ready).toBeChecked();
  await ready.press("ArrowDown");
  const draft = page.getByRole("menuitemradio", { name: /^Create as draft/ });
  await expect(draft).toBeFocused();
  await draft.press("Enter");
  await expect(mode).toBeFocused();
  await expect(submitChangeset(page)).toHaveAccessibleName("Create as draft");
  const post = page.waitForRequest(req => req.method() === "POST" && changesetEndpoint.test(req.url()));
  await submitChangeset(page).click();
  expect((await post).postDataJSON()).toEqual({ targets: [releaseTarget], title: "Document release checks", description, draft: true });
  await expect(page).toHaveURL(`${listPath}/CS-E2E-NEW-1`);
});

test("the list opens the create form and submission opens the new changeset", async ({ page }) => {
  let finishLoading!: () => void;
  const loading = new Promise<void>(resolve => { finishLoading = resolve; });
  await page.route(repositoryRefs, async route => {
    await loading;
    await route.fallback();
  });
  await mockReleaseComparison(page);
  await page.goto(listPath);
  await expect(page.getByRole("button", { name: /Source branch/ })).toHaveCount(0);
  await page.getByRole("link", { name: "New changeset", exact: true }).click();
  await expect(page).toHaveURL(createPath);
  await expect(page.getByRole("heading", { name: "Comparing changes", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Repository\b/ })).toHaveText("easyhaloo/agentforge");
  const branch = page.getByRole("button", { name: /Source branch/ });
  await expect(page.getByRole("status").filter({ hasText: "Loading branches…" })).toBeVisible();
  await expect(branch).toBeDisabled();
  await expect(createForm(page)).toBeHidden();
  finishLoading();
  await expect(branch).toBeEnabled();
  await branch.press("ArrowDown");
  const search = page.getByRole("combobox", { name: "Search branches" });
  await expect(search).toBeFocused();
  await search.fill("rel");
  await search.press("Enter");
  await expect(branch).toBeFocused();
  await expect(branch).toContainText("release");
  await openChangeset(page);
  const submit = submitChangeset(page);
  const title = page.getByRole("textbox", { name: "Add a title", exact: true });
  await expect(title).toHaveValue("Document release checks");
  await expect(title).toHaveAttribute("maxlength", "200");
  await title.fill("   ");
  await expect(title).toHaveAccessibleDescription("Enter a title to create the changeset.");
  await expect(submit).toBeDisabled();
  await title.fill("  Changeset from release  ");
  let completePost!: () => void;
  const pendingPost = new Promise<void>(resolve => { completePost = resolve; });
  await page.route(changesetEndpoint, async route => {
    if (route.request().method() === "POST") await pendingPost;
    await route.fallback();
  });
  const creation = page.waitForRequest(request => request.method() === "POST" && new URL(request.url()).pathname.endsWith("/changesets"));
  await submit.click();
  expect((await creation).postDataJSON()).toEqual({ targets: [releaseTarget], title: "Changeset from release", description: "", draft: false });
  try {
    await expect(title).toBeDisabled();
    await expect(branch).toBeVisible();
    await expect(branch).toBeDisabled();
    await expect(page.getByRole("button", { name: "Creating changeset…" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "New changeset", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Choose creation mode" })).toBeDisabled();
  } finally {
    completePost();
  }
  await expect(page).toHaveURL(`${listPath}/CS-E2E-NEW-1`);
  await expect(page.getByRole("heading", { name: "Changeset from release" })).toBeVisible();
  await expect(page.getByText("Changeset created.", { exact: true })).toBeVisible();
});

test("switching repositories clears the branch and describes an empty repository in Chinese", async ({ page }) => {
  await mockReleaseComparison(page);
  await page.addInitScript(() => localStorage.setItem("agentforge-language", "zh-CN"));
  await page.route("**/api/v1/organizations/org-demo/repositories", route => route.fulfill({ json: { items: [
    { slug: "easyhaloo/agentforge", default_branch: "main" }, { slug: "demo/empty", default_branch: "trunk" },
  ] } }));
  await page.route("**/repositories/demo/empty/refs", route => route.fulfill({ json: { items: [] } }));
  await page.goto(createPath);
  const branch = page.getByRole("button", { name: /来源分支/ });
  await selectOption(page, branch, "release");
  const form = createForm(page, "新建变更集");
  await expect(form).toBeHidden();
  const repo = page.getByRole("button", { name: /代码仓库/ });
  await repo.press("Enter");
  const search = page.getByRole("combobox", { name: "搜索仓库" });
  await search.fill("trunk");
  await expect(page.getByRole("option")).toHaveCount(1);
  await expect(page.getByRole("option")).toHaveAccessibleName(/demo\/empty.*默认分支：trunk/);
  await search.press("Escape");
  await expect(repo).toBeFocused();
  await repo.press("Space");
  await search.press("ArrowDown");
  await search.press("Enter");
  await expect(repo).toBeFocused();
  await expect(repo).toHaveText("demo/empty");
  await expect(branch).toBeDisabled();
  await expect(branch).toContainText("选择分支");
  await expect(page.getByRole("status").filter({ hasText: "此仓库暂无分支" })).toBeVisible();
  await openChangeset(page, "新建变更集");
  await page.getByRole("textbox", { name: "添加标题" }).fill("新变更");
  await page.getByRole("button", { name: "选择创建方式" }).click();
  await page.getByRole("menuitemradio", { name: /^创建为草稿/ }).click();
  await expect(form.getByRole("button", { name: "创建为草稿", exact: true })).toBeDisabled();
});

test("branch loading failure blocks submission until retry and create errors preserve the title", async ({ page }) => {
  await mockReleaseComparison(page);
  const unavailable = (route: Route) => route.fulfill({ status: 503, json: {} });
  await page.route(repositoryRefs, unavailable);
  await page.route(changesetEndpoint, route => route.request().method() === "POST"
    ? route.fulfill({ status: 422, json: { title: "Invalid changeset target" } }) : route.fallback());
  await page.goto(createPath);
  await expect(page.getByRole("status").filter({ hasText: "Branches could not be loaded" })).toBeVisible();
  const branch = page.getByRole("button", { name: /Source branch/ });
  await expect(branch).toBeDisabled();
  const title = page.getByRole("textbox", { name: "Add a title", exact: true });
  await expect(createForm(page)).toBeHidden();
  const newChangeset = page.getByRole("button", { name: "New changeset", exact: true });
  await expect(newChangeset).toHaveCount(1);
  await newChangeset.click();
  await expect(title).toBeFocused();
  await expect(newChangeset).toHaveCount(1);
  await title.fill("Retry release");
  const submit = submitChangeset(page);
  await expect(submit).toBeDisabled();
  await page.unroute(repositoryRefs, unavailable);
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await selectOption(page, branch, "release");
  await page.getByRole("button", { name: "Choose creation mode" }).click();
  await page.getByRole("menuitemradio", { name: /^Create as draft/ }).click();
  const creation = page.waitForRequest(req => req.method() === "POST" && changesetEndpoint.test(req.url()));
  await submit.click();
  expect((await creation).postDataJSON()).toEqual({ targets: [releaseTarget], title: "Retry release", description: "", draft: true });
  await expect(createForm(page).getByRole("alert")).toBeVisible();
  await expect(title).toHaveValue("Retry release");
});

test("Cancel stays available while repositories load and when loading fails", async ({ page }) => {
  let finish!: () => void;
  const pending = new Promise<void>(resolve => { finish = resolve; });
  await page.route("**/api/v1/organizations/org-demo/repositories", async route => {
    await pending;
    await route.fulfill({ status: 503, json: {} });
  });
  await page.goto(createPath);
  const cancel = page.getByRole("link", { name: "Cancel" });
  try {
    await expect(page.getByRole("status").filter({ hasText: "Loading repositories" })).toBeVisible();
    await expect(cancel).toHaveAttribute("href", listPath);
  } finally {
    finish();
  }
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  await cancel.click();
  await expect(page).toHaveURL(listPath);
});

test("the creation page explains why a workspace without repositories cannot create", async ({ page }) => {
  await page.route("**/api/v1/organizations/org-demo/repositories", route => route.fulfill({ json: { items: [] } }));
  await page.goto(createPath);
  await expect(page.getByRole("status").filter({ hasText: "No repositories registered" })).toBeVisible();
  await expect(page.getByRole("button", { name: "New changeset", exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: "Cancel", exact: true }).click();
  await expect(page).toHaveURL(listPath);
  await expect(page.getByRole("heading", { name: "No repositories registered" })).toBeVisible();
  await expect(page.getByRole("link", { name: "New changeset", exact: true })).toHaveCount(0);
});

test("viewers can open the list but cannot create changesets even via a direct link", async ({ page }) => {
  await installApiMocks(page, { organizations: [{ ...demoOrganization, role: "viewer" }] });
  await page.goto(listPath);
  await expect(page.getByRole("link", { name: "Browser test baseline" })).toBeVisible();
  await expect(page.getByRole("link", { name: "New changeset", exact: true })).toHaveCount(0);
  await page.goto(createPath);
  await expect(page.getByText("You do not have permission to create changesets in this organization.")).toBeVisible();
  await expect(page.getByRole("button", { name: "New changeset", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Cancel", exact: true })).toHaveAttribute("href", listPath);
});

for (const status of ["suspended", "pending_deletion"] as const) {
  test(`a ${status} organization cannot start a changeset`, async ({ page }) => {
    const organization = { ...demoOrganization, status };
    await installApiMocks(page, { organizations: [organization] });
    await page.goto(listPath);
    await expect(page.getByRole("link", { name: "Browser test baseline" })).toBeVisible();
    await expect(page.getByRole("link", { name: "New changeset", exact: true })).toHaveCount(0);
    await page.goto(createPath);
    await expect(page.getByRole("status").filter({ hasText: "This organization is read-only" })).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Add a title" })).toHaveCount(0);
  });
}

for (const theme of ["light", "dark"] as const) {
  test(`the ${theme} list and create layouts fit desktop and 390px`, async ({ page }) => {
    const id = "12345678abcdef9012345678abcdef90";
    const revision = "48bbefa8c453";
    const item = storedChangeset(id, "Delivery without a source branch");
    item.changeset.revisions.push({ id: "rev-1", ref: `refs/agentforge/changesets/${id}/${revision.padEnd(40, "b")}`, commit_sha: revision.padEnd(40, "b"), created_at: now });
    await page.route(changesetEndpoint, route => route.fulfill({ json: { items: [item], total: 1 } }));
    await page.emulateMedia({ colorScheme: theme });
    await page.goto(listPath);
    const list = page.locator(".changesets-list");
    const row = list.getByRole("row").filter({ hasText: item.changeset.title });
    const newLink = list.getByRole("link", { name: "New changeset", exact: true });
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expect(newLink).toHaveClass(/af-button--primary/);
    await expect(row.getByText("— → main")).toBeVisible();
    await expect(row.getByText(id.slice(0, 8), { exact: true })).toHaveAttribute("title", id);
    await expect(row).not.toContainText("refs/agentforge/changesets/");
    await expect(page.getByRole("main")).not.toContainText(/PostgreSQL|persisted|Server validated/i);
    const sha = row.getByText(revision, { exact: true });
    await expect(sha).toHaveClass("mono");
    const versionHeader = list.getByRole("columnheader", { name: "Version" });
    const checkColumns = async () => {
      await expect(versionHeader).toHaveCSS("white-space", "nowrap");
      for (const index of [2, 3, 4, 5]) {
        await expect(row.getByRole("cell").nth(index)).toHaveCSS("white-space", "nowrap");
      }
      await expect.poll(() => list.locator(".af-table-wrap").evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
    };
    await checkColumns();
    await expectPageToFit(page);
    await capture(page, `remediation-list-${theme}-desktop`);
    await list.getByRole("button", { name: "Compact display density" }).click();
    await checkColumns();

    await mockReleaseComparison(page);
    await newLink.click();
    const form = createForm(page);
    await selectOption(page, page.getByRole("button", { name: /^Source branch/ }), "release");
    await openChangeset(page);
    await expect(form.getByRole("textbox", { name: "Add a title", exact: true })).toHaveValue("Document release checks");
    await form.getByRole("textbox", { name: "Add a description" }).fill("Update the release checklist with the smoke test.");
    await page.getByRole("tab", { name: "Files changed 1", exact: true }).click();
    await expect(page.getByRole("tabpanel").getByRole("heading", { name: /README\.md/ })).toBeVisible();
    await expectPageToFit(page);
    await capture(page, `remediation-create-${theme}-desktop`);

    await page.setViewportSize({ width: 390, height: 844 });
    await form.getByRole("button", { name: "New changeset" }).scrollIntoViewIfNeeded();
    await expect(form.getByRole("button", { name: "New changeset" })).toBeInViewport();
    await page.evaluate(() => window.scrollTo(0, 0));
    await expectPageToFit(page);
    await expect(page.getByRole("complementary", { name: "Participating repositories" })).toBeVisible();
    await capture(page, `remediation-create-${theme}-390`);
    await page.goto(listPath);
    await expect(row.getByText("— → main")).toBeVisible();
    await expect(newLink).toBeInViewport();
    await expect.poll(() => list.locator(".af-table-wrap").evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
    await expectPageToFit(page);
    await capture(page, `remediation-list-${theme}-390`);
  });
}

test("overview explains the current gates and closing and reopening restore focus", async ({ page }) => {
  await page.goto(changeset);
  const gates = page.getByRole("region", { name: "Gate checklist" });
  await expect(gates.getByText("Passed", { exact: true })).toHaveCount(3);
  await expect(gates.getByText("0 of 1 approvals received. More reviews are needed.")).toBeVisible();
  await capture(page, "02-gate-checklist");
  const close = page.getByRole("button", { name: "Close changeset", exact: true });
  await close.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(close).toBeFocused();
  await close.press("Enter");
  const transition = (action: string) => page.waitForRequest(request => request.url().endsWith("/changesets/CS-E2E-01/state")
    && request.method() === "POST" && request.postDataJSON().action === action);
  const closing = transition("close");
  await dialog.getByRole("button", { name: "Close changeset" }).click();
  await closing;
  await expect(gates.getByText("This changeset is closed. Reopen it to continue delivery.")).toBeVisible();
  const reopen = page.getByRole("button", { name: "Reopen changeset", exact: true });
  await expect(reopen).toBeFocused();
  await capture(page, "06-closed-changeset");
  await page.getByRole("link", { name: "Revisions", exact: true }).click();
  await expect(page.getByRole("button", { name: "Add revision" })).toBeDisabled();
  await reopen.press("Enter");
  const reopening = transition("reopen");
  await dialog.getByRole("button", { name: "Reopen changeset" }).click();
  await reopening;
  await expect(close).toBeFocused();
  await expect(page.getByRole("combobox", { name: "Branch or tag" })).toBeEnabled();
});

test("the Files tab compares the current revision against the repository default commit", async ({ page }) => {
  await page.goto(changeset);
  const comparison = page.waitForRequest(request => new URL(request.url()).pathname.endsWith("/compare"));
  await page.getByRole("link", { name: "Files", exact: true }).press("Enter");
  const query = new URL((await comparison).url()).searchParams;
  expect(query.get("base")).toBe("a".repeat(40));
  expect(query.get("head")).toBe("sha-main");
  const files = page.getByRole("region", { name: "Files" });
  await expect(files.getByRole("heading", { name: /README\.md/ })).toBeVisible();
  await expect(files.getByText(/Compared with main.*Read-only/)).toBeVisible();
  await capture(page, "05-read-only-diff");
});

test("PR shows current reviewers and collapses historical reviews and evaluations", async ({ page }) => {
  await page.goto(pull);
  await expect(page.getByText("1 of 2 approvals")).toBeVisible();
  await expect(page.locator(".pull-review-list")).toContainText("Taylor OwnerApproved");
  await expect(page.locator(".pull-review-list")).toContainText("Alex DeveloperReview pending");
  const reviews = page.getByText("Historical review (1)", { exact: true });
  const stale = page.getByText("Historical reviewer", { exact: true });
  await expect(stale).toBeHidden();
  await capture(page, "07-pr-reviewers");
  await reviews.press("Enter");
  await expect(stale).toBeVisible();
  await page.goto(`${pull}/checks`);
  await expect(page.getByText("Current revision checks passed.")).toBeVisible();
  const evaluations = page.getByText("Historical evaluation (1)", { exact: true });
  const old = page.getByText("Trusted evaluation passed.", { exact: true });
  await expect(old).toBeHidden();
  await capture(page, "08-pr-evaluation-history");
  await evaluations.press("Enter");
  await expect(old).toBeVisible();
});

test("PR Files switches to a read-only comparison with the preceding revision", async ({ page }) => {
  await page.goto(`${pull}/files`);
  const picker = page.getByRole("combobox", { name: "Compare current revision with" });
  await expect(picker).toContainText("Base branch · main");
  const comparison = page.waitForRequest(request => new URL(request.url()).pathname.endsWith("/compare"));
  await selectOption(page, picker, "Previous revision · bbbbbbb");
  const query = new URL((await comparison).url()).searchParams;
  expect(query.get("base")).toBe("b".repeat(40));
  expect(query.get("head")).toBe("c".repeat(40));
  await expect(page.getByRole("heading", { name: /README\.md/ })).toBeVisible();
  await capture(page, "09-pr-previous-revision");
  await selectOption(page, picker, "Base branch · main");
  await expect(page.getByRole("heading", { name: /README\.md/ })).toHaveCount(0);
});

test("320px dark Chinese view fits the changeset list and detail and the PR", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.addInitScript(() => localStorage.setItem("agentforge-language", "zh-CN"));
  const fits = () => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.goto("/orgs/demo/changesets");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("button", { name: "筛选类型" })).toBeVisible();
  await fits();
  await page.goto(changeset);
  await expect(page.getByRole("region", { name: "门禁检查清单" })).toBeVisible();
  await fits();
  await capture(page, "10-narrow-dark-zh");
  await page.goto(pull);
  await expect(page.getByText("已获 1 / 2 个批准")).toBeVisible();
  await fits();
});

const deliveryTitle = "Publish the release manifest";
const deliveryDescription = "Ship the **manifest** and its documentation together.";
const targetCases = [
  { repository: "easyhaloo/agentforge", base_branch: "main", source_branch: "release", file: "manifest.json", before: "{}", after: '{ "version": 2 }', base_sha: "a".repeat(40), head_sha: "b".repeat(40), merged: "e".repeat(40) },
  { repository: "demo/docs", base_branch: "trunk", source_branch: "guide", file: "release.md", before: "Draft release notes", after: "Publish the manifest", base_sha: "c".repeat(40), head_sha: "d".repeat(40), merged: "f".repeat(40) },
];
const jointID = "CS-E2E-JOINT";
const jointPath = `${listPath}/${jointID}`;
const orgAPI = "/api/v1/organizations/org-demo";
const revisionID = "joint-revision";

async function installJointDelivery(page: Page) {
  const targets = targetCases.map(({ repository, base_branch, source_branch }) => ({ repository, base_branch, source_branch }));
  const pins = targetCases.map(({ repository, source_branch: ref, base_sha, head_sha: commit_sha }) => ({ repository, ref, commit_sha, base_sha, parent_sha: base_sha }));
  const comparisons = targetCases.map(({ repository, base_sha, head_sha, file, before, after }) => ({
    repository, base_sha, head_sha, commits_truncated: false,
    commits: [{ sha: head_sha, parents: [base_sha], author: "Taylor Owner", authored_at: now, subject: `Update ${file}` }],
    patch: `diff --git a/${file} b/${file}\n--- a/${file}\n+++ b/${file}\n@@ -1 +1 @@\n-${before}\n+${after}\n`,
  }));
  await page.route(`${orgAPI}/repositories`, route => route.fulfill({ json: { items: targets.map((t, i) => ({
    id: `repo-${i}`, organization_id: "org-demo", slug: t.repository, default_branch: t.base_branch, created_by: "user-owner", created_at: now, updated_at: now,
  })) } }));
  for (const [i, t] of targetCases.entries()) {
    const repo = `${orgAPI}/repositories/${t.repository}`;
    await page.route(`${repo}/refs`, route => route.fulfill({ json: {
      repository: t.repository, default_branch: t.base_branch, resolved_commit_sha: t.base_sha, git_credentials_available: true,
      items: [{ kind: "branch", name: t.base_branch, sha: t.base_sha }, { kind: "branch", name: t.source_branch, sha: t.head_sha }],
    } }));
    await page.route(`${repo}/compare?**`, route => {
      const query = new URL(route.request().url()).searchParams;
      expect(query.get("base")).toBe(`refs/heads/${t.base_branch}`);
      expect(query.get("mode")).toBe("merge-base");
      expect(query.get("include_commits")).toBe("true");
      if (query.get("head") === query.get("base")) return route.fulfill({ json: { ...comparisons[i], head_sha: t.base_sha, patch: "", commits: [] } });
      expect(query.get("head")).toBe(`refs/heads/${t.source_branch}`);
      return route.fulfill({ json: comparisons[i] });
    });
  }
  let item: StoredChangeset | undefined;
  await page.route(changesetEndpoint, route => {
    if (route.request().method() === "GET") return route.fulfill({ json: { items: item ? [item] : [], total: item ? 1 : 0, limit: 25, offset: 0 } });
    const body = route.request().postDataJSON();
    expect(body).toEqual({ title: deliveryTitle, description: deliveryDescription, draft: false,
      targets: targets.map((target, i) => ({ ...target, expected_head_sha: pins[i].commit_sha })),
    });
    item = { version: 1, created_at: now, updated_at: now, status: "evaluation_pending", changeset: {
      id: jointID, created_by: "user-owner", repository: targets[0].repository, title: body.title, description: body.description,
      draft: body.draft, targets, revisions: [{ ...pins[0], targets: pins, id: revisionID, created_at: now }],
      evaluations: [], evidence: [], reviews: [], audit: [
        { sequence: 1, actor: "user-owner", operation: "changeset.created", target_id: jointID, outcome: "succeeded", at: now },
        { sequence: 2, actor: "user-owner", operation: "revision.created", target_id: revisionID, outcome: "succeeded", at: now },
      ],
    } };
    return route.fulfill({ status: 201, json: item });
  });
  const detail = `${orgAPI}/changesets/${jointID}`;
  await page.route(detail, route => route.fulfill({ json: item }));
  await page.route(`${detail}/comparison`, route => route.fulfill({ json: { targets: targets.map((target, i) => ({ ...target, ...comparisons[i] })) } }));
  await page.route(`${detail}/evaluations`, route => {
    const c = item!.changeset;
    c.evaluations.push({ id: "evaluation", revision_id: revisionID, base_sha: pins[0].base_sha, status: "passed", summary: "All target evaluations passed", created_at: now });
    c.evidence.push({ id: "report", revision_id: revisionID, evaluation_id: "evaluation", kind: "report", uri: "artifact://joint-report", sha256: "1".repeat(64), status: "active", created_at: now });
    item!.status = "review_required";
    item!.version++;
    return route.fulfill({ json: item });
  });
  await page.route(`${detail}/reviews`, route => {
    expect(route.request().postDataJSON()).toEqual({ reviewer_id: "user-member", comment: "" });
    item!.changeset.reviews.push({ id: "review", revision_id: revisionID, reviewer: "user-member", status: "pending", comment: "", created_at: now });
    item!.status = "in_review";
    item!.version++;
    return route.fulfill({ status: 201, json: item });
  });
  await page.route(`${detail}/reviews/review/decision`, route => {
    expect(route.request().postDataJSON()).toEqual({ approved: true, comment: "" });
    item!.changeset.reviews[0].status = "approved";
    item!.status = "ready_to_merge";
    item!.version++;
    return route.fulfill({ json: item });
  });
  let conflict = true;
  await page.route(`${orgAPI}/merge-preview`, route => {
    const body = route.request().postDataJSON();
    const target = targetCases.find(t => t.repository === body.repository)!;
    expect(body).toEqual({ repository: target.repository, target: target.base_branch, sources: [target.source_branch] });
    const blocked = conflict && target === targetCases[1];
    if (blocked) conflict = false;
    return route.fulfill({ json: {
      target: { ref: target.base_branch, sha: target.base_sha }, sources: [{ ref: target.source_branch, sha: target.head_sha }],
      ...(blocked ? { status: "conflict", conflictPaths: [target.file] } : { status: "clean", candidateSHA: target.merged }),
    } });
  });
  await page.route(`${detail}/merge`, route => {
    expect(route.request().method()).toBe("POST");
    expect(route.request().postDataJSON()).toEqual({});
    expect(item!.status).toBe("ready_to_merge");
    const results = targetCases.map(t => ({ repository: t.repository, target_ref: `refs/heads/${t.base_branch}`, merge_commit_sha: t.merged }));
    item!.changeset.merge = { id: "merge", actor: "user-member", revision_id: revisionID, created_at: now,
      commit_sha: results[0].merge_commit_sha, target_ref: results[0].target_ref, targets: results };
    item!.status = "merged";
    item!.version++;
    return route.fulfill({ json: item });
  });
}

for (const theme of ["light", "dark"] as const) {
  for (const width of [1280, 390]) {
    test(`multi-target delivery in ${theme} at ${width}px`, async ({ page, context }) => {
      await installJointDelivery(page);
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      const captureState = async (state: "create-banner" | "create-mode" | "create" | "create-preview" | "create-files" | "detail" | "toast") => {
        const mode = process.env.JOINT_SCREENSHOTS;
        if (mode === "1" || (mode === "create" && state.startsWith("create"))) {
          await page.evaluate(() => document.fonts.ready.then(() => window.scrollTo(0, 0)));
          await page.screenshot({ path: `../../docs/testing/screenshots/cross-repo-changesets/${state}-${theme}-${width}.png`, fullPage: true, animations: "disabled" });
        }
        // Keep checking review and merge even if a screenshot exposes a layout regression.
        const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
        expect.soft(pageWidth, `${state} must fit the ${width}px viewport`).toBeLessThanOrEqual(width);
      };
      await page.goto(listPath);
      await page.getByRole("link", { name: "New changeset" }).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(page.getByRole("heading", { name: "Comparing changes", exact: true })).toBeVisible();
      const form = createForm(page);
      const add = page.getByRole("button", { name: "Add repository" });
      const create = submitChangeset(page);
      for (const [i, target] of targetCases.entries()) {
        if (i) await add.click();
        const group = page.getByRole("group", { name: `Repository ${i + 1}`, exact: true });
        const source = group.getByRole("button", { name: /^Source branch/ });
        await expect(group.getByRole("button", { name: /^Base branch/ })).toContainText(target.base_branch);
        if (i === 0) {
          await expect(group.getByRole("button", { name: "Remove repository" })).toBeDisabled();
          await selectOption(page, source, target.base_branch);
          await expect(group.getByRole("status")).toContainText("No differences");
          await expect(form).toBeHidden();
          await expect(page.getByRole("button", { name: "New changeset", exact: true })).toHaveCount(1);
          await expect(group.getByRole("status")).toHaveCSS("color", await themeColor(page, "--fgColor-attention"));
          await expect(form).toBeHidden();
        } else {
          await expect(form).toBeHidden();
          await group.getByRole("button", { name: /^Repository\b/ }).click();
          await expect(page.getByRole("option", { name: /easyhaloo\/agentforge/ })).toBeDisabled();
          await page.keyboard.press("Escape");
        }
        await selectOption(page, source, target.source_branch);
        await expect(group.getByRole("status")).toContainText("Able to create");
        await expect(group.getByRole("status")).toHaveCSS("color", await themeColor(page, "--fgColor-success"));

      }
      await expect(add).toBeDisabled();
      await expect(page.getByRole("button", { name: "New changeset", exact: true })).toHaveCount(1);
      await expect(page.getByText("2 repositories · 2 commits · 2 changed files", { exact: true })).toBeVisible();
      const commitsTab = page.getByRole("tab", { name: "Commits 2", exact: true });
      const filesTab = page.getByRole("tab", { name: "Files changed 2", exact: true });
      for (const tab of [commitsTab, filesTab]) await expect(tab.locator(".af-counter")).toHaveText("2");
      await expect(commitsTab).toHaveAttribute("aria-selected", "true");
      const preview = page.getByRole("tabpanel");
      const repositoryPreview = (slug: string) => preview.getByRole("region", { name: slug, exact: true });
      for (const target of targetCases) {
        const group = repositoryPreview(target.repository);
        await expect(group.getByRole("heading", { name: target.repository, exact: true })).toBeVisible();
        await expect(group.getByText(`Update ${target.file}`, { exact: true })).toBeVisible();
      }
      const remove = page.getByRole("group", { name: "Repository 2", exact: true }).getByRole("button", { name: "Remove repository" });
      await expect(remove).toBeEnabled();
      await expect(remove.locator("svg")).toHaveCSS("color", await themeColor(page, "--fgColor-danger"));
      await expect(remove).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(remove).toHaveCSS("border-top-width", "0px");
      await remove.hover();
      await expect(remove).toHaveCSS("background-color", await themeColor(page, "--bgColor-danger-muted"));
      await expect(remove.locator("svg")).toHaveCSS("color", await themeColor(page, "--fgColor-danger"));
      await page.mouse.move(0, 0);
      await expect(form).toBeHidden();
      await captureState("create-banner");
      await openChangeset(page);
      const title = form.getByRole("textbox", { name: "Add a title", exact: true });
      await expect(title).toBeFocused();
      await expect(title).toHaveValue(/^Update /);
      await expect(page.getByRole("button", { name: "New changeset", exact: true })).toHaveCount(1);
      const compare = page.locator(".changeset-compare");
      await expect(compare.getByRole("button", { name: /^Source branch/ }).last()).toBeEnabled();
      const compareBox = (await compare.boundingBox())!;
      expect(compareBox.y + compareBox.height).toBeLessThan((await title.boundingBox())!.y);
      const previewHeading = page.locator(".changeset-preview-heading");
      await expect(previewHeading).toHaveCSS("border-bottom-color", await themeColor(page, "--borderColor-default"));
      await expect(previewHeading).toHaveCSS("border-bottom-width", "1px");
      await expect(previewHeading.getByRole("tablist")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await title.fill(deliveryTitle);
      const editor = form.getByRole("textbox", { name: "Add a description" });
      const write = form.getByRole("tab", { name: "Write", exact: true });
      const header = form.locator(".af-markdown-editor__header");
      const headerBox = (await header.boundingBox())!;
      const tabBox = (await write.boundingBox())!;
      expect([tabBox.x, tabBox.y]).toEqual([headerBox.x, headerBox.y]);
      await expect(write).toHaveCSS("background-color", await themeColor(page, "--bgColor-default"));
      await expect(editor).toHaveCSS("border-top-color", await themeColor(page, "--borderColor-default"));
      await expect(editor).toHaveCSS("min-height", "160px");
      await expect(editor).toHaveCSS("padding", "8px 12px");
      const bold = form.getByRole("button", { name: "Bold", exact: true });
      await expect(bold).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await bold.hover();
      await expect(bold).toHaveCSS("background-color", await themeColor(page, "--control-transparent-bgColor-hover"));
      await editor.fill("Ship the manifest and its documentation together.");
      await editor.evaluate((field: HTMLTextAreaElement) => field.setSelectionRange(9, 17));
      await bold.click();
      await expect(editor).toBeFocused();
      await expect(editor).toHaveValue(deliveryDescription);
      const participants = form.getByRole("complementary", { name: "Participating repositories" });
      for (const target of targetCases) await expect(participants).toContainText(target.repository);
      const sidebar = (await participants.boundingBox())!;
      const input = (await title.boundingBox())!;
      if (width === 390) expect(sidebar.y).toBeGreaterThan(input.y + input.height);
      else expect(sidebar.x).toBeGreaterThan(input.x + input.width);
      const actions = form.locator(".changeset-form__actions");
      const split = actions.getByRole("group", { name: "Choose creation mode" });
      await expect(actions.locator(":scope > *")).toHaveCount(1);
      await expect(split.getByRole("button")).toHaveCount(2);
      const splitBox = (await split.boundingBox())!;
      expect(splitBox.x + splitBox.width).toBeCloseTo(input.x + input.width, 0);
      await captureState("create");
      const mode = form.getByRole("button", { name: "Choose creation mode" });
      await mode.click();
      const menu = form.getByRole("menu", { name: "Choose creation mode" });
      await menu.getByRole("menuitemradio", { name: /^Create as draft/ }).click();
      await expect(create).toHaveAccessibleName("Create as draft");
      await mode.click();
      await expect(menu.getByRole("menuitemradio", { checked: true })).toHaveText(/Create as draft/);
      await captureState("create-mode");
      await menu.getByRole("menuitemradio", { name: "New changeset" }).click();
      await expect(create).toHaveAccessibleName("New changeset");
      await form.getByRole("tab", { name: "Write" }).focus();
      await page.keyboard.press("ArrowRight");
      await expect(form.getByRole("tabpanel", { name: "Preview" }).locator("strong")).toHaveText("manifest");
      await expect(form.getByRole("toolbar")).toBeHidden();
      await captureState("create-preview");
      await form.getByRole("tab", { name: "Write" }).click();
      await expect(editor).toHaveValue(deliveryDescription);
      await filesTab.click();
      await expect(filesTab).toHaveAttribute("aria-selected", "true");
      for (const target of targetCases) {
        const group = repositoryPreview(target.repository);
        await expect(group.getByRole("heading", { name: target.repository, exact: true })).toBeVisible();
        await expect(group.getByRole("heading", { name: target.file, exact: true })).toBeVisible();
        await expect(group).toContainText(target.after);
      }
      await captureState("create-files");
      await commitsTab.click();
      await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(page.url()).origin });
      for (const target of targetCases) {
        await repositoryPreview(target.repository).getByRole("button", { name: /copy.*sha/i }).click();
        await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(target.head_sha);
        await page.getByRole("button", { name: "Dismiss notification" }).click();
      }
      await create.click();
      await expect(page).toHaveURL(jointPath);
      const toast = page.getByRole("region", { name: "Notifications" }).getByRole("status").filter({ hasText: "Changeset created." });
      await expect(toast).toBeVisible();
      await expect(toast.locator(".af-notification__icon")).toHaveCSS("background-color", await themeColor(page, "--bgColor-success-emphasis"));
      const dismiss = toast.getByRole("button", { name: "Dismiss notification" });
      await expect(dismiss).toHaveCSS("color", await themeColor(page, "--fgColor-muted"));
      await expect(toast).toHaveCSS("background-color", await themeColor(page, "--overlay-bgColor"));
      await expect(toast).toHaveCSS("border-color", await themeColor(page, "--borderColor-default"));
      await expect(page.getByRole("region", { name: "Notifications" })).toHaveCSS("z-index", "70");
      await captureState("toast");
      await dismiss.hover();
      await expect(dismiss).toHaveCSS("background-color", await themeColor(page, "--control-bg-hover"));
      await expect(dismiss).toHaveCSS("color", await themeColor(page, "--fgColor-default"));
      const matrix = page.getByRole("region", { name: "Target repositories" });
      for (const t of targetCases) {
        const row = matrix.getByRole("row", { name: new RegExp(t.repository) });
        await expect(row).toContainText(`${t.base_branch} ← ${t.source_branch}`);
        await expect(row.getByTitle(t.head_sha)).toHaveText(t.head_sha.slice(0, 12));
        const status = row.getByText("Not merged", { exact: true });
        await expect(status).toBeVisible();
        if (width === 390) {
          await expect(status).toHaveCSS("white-space", "nowrap");
          const line = (cell: Locator) => cell.evaluate(element => {
            const range = document.createRange();
            range.selectNodeContents(element);
            return Array.from(range.getClientRects(), rect => rect.top);
          });
          const repo = await line(row.getByRole("cell", { name: t.repository, exact: true }));
          expect(repo).toHaveLength(1);
          const [branchY] = await line(row.getByText(`${t.base_branch} ← ${t.source_branch}`));
          expect(branchY).toBeGreaterThan(Math.max(repo[0], ...(await line(status))));
          expect(Math.abs((await line(row.getByTitle(t.head_sha)))[0] - branchY)).toBeLessThan(4);
        }
      }
      // Reopen the persisted record via its list badge before capturing the overview.
      await page.goto(listPath);
      const row = page.getByRole("row").filter({ has: page.getByRole("link", { name: deliveryTitle }) });
      await expect(row.getByText("+1 repo", { exact: true })).toHaveAttribute("title", targetCases.map(t => `${t.repository}: ${t.base_branch} ← ${t.source_branch}`).join("\n"));
      await row.getByRole("link", { name: deliveryTitle }).click();
      await expect(matrix).toBeVisible();
      await captureState("detail");
      const tabs = page.getByRole("navigation", { name: "Changeset sections" });
      const tab = (name: string) => tabs.getByRole("link", { name, exact: true }).click();
      await tab("Revisions");
      for (const t of targetCases) {
        const snapshot = page.getByRole("listitem").filter({ has: page.getByText(t.repository, { exact: true }) });
        await expect(snapshot).toContainText(t.base_sha);
        await expect(snapshot).toContainText(t.head_sha);
      }
      await tab("Files");
      const files = page.getByRole("region", { name: "Files" });
      for (const t of targetCases) {
        const group = files.locator("details").filter({ has: page.locator("summary").filter({ hasText: t.repository }) });
        await expect(group.getByRole("heading", { name: new RegExp(t.file) })).toBeVisible();
        await expect(group).toContainText(t.after);
      }
      await files.locator("summary").filter({ hasText: targetCases[0].repository }).click();
      await expect(files.getByRole("heading", { name: /manifest\.json/ })).toBeHidden();
      await expect(files.getByRole("heading", { name: /release\.md/ })).toBeVisible();
      await tab("Evaluation");
      await page.getByRole("button", { name: "Run evaluation" }).click();
      await expect(page.getByText("Review required", { exact: true })).toBeVisible();
      await tab("Review");
      await selectOption(page, page.getByRole("combobox", { name: "Organization member" }), "Alex Developer");
      await page.getByRole("button", { name: "Assign review" }).click();
      await expect(page.getByText(/Assigned to Alex Developer/)).toBeVisible();
      // The owner cannot approve their own delivery. Continue as the assigned reviewer.
      await page.route("/api/v1/me", route => route.fulfill({ json: { user_id: "user-member", display_name: "Alex Developer", email: "alex@example.test", organizations: [{ ...demoOrganization, role: "member" }] } }));
      await page.reload();
      await page.getByRole("button", { name: "Approve", exact: true }).click();
      await expect(page.getByText("Ready to merge", { exact: true })).toBeVisible();
      await tab("Merge");
      const merge = page.getByRole("region", { name: "Merge", exact: true });
      const button = merge.getByRole("button", { name: "Merge changeset" });
      const outcome = (repository: string) => merge.locator(`[data-repository="${repository}"]`);
      await expect(outcome(targetCases[0].repository)).toContainText("No conflicts");
      await expect(outcome(targetCases[1].repository)).toContainText("Merge conflict");
      await expect(outcome(targetCases[1].repository)).toContainText(targetCases[1].file);
      await expect(button).toBeDisabled();
      await merge.getByRole("button", { name: "Recheck merge previews" }).click();
      for (const t of targetCases) await expect(outcome(t.repository)).toContainText("No conflicts");
      await button.click();
      await expect(merge.getByRole("heading", { name: "Merge outcomes" })).toBeVisible();
      for (const t of targetCases) await expect(outcome(t.repository)).toContainText(t.merged);
    });
  }
}
