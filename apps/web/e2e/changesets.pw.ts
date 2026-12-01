import { expect, test, type Locator, type Page } from "@playwright/test";
import { installApiMocks } from "./support/api-mocks";

test.beforeEach(async ({ page }) => {
  await installApiMocks(page, { includeRedesignedPull: true });
});

const changeset = "/orgs/demo/changesets/CS-E2E-01";
const pull = "/orgs/demo/repositories/easyhaloo/agentforge/pulls/PR-E2E-05";
const screenshotDir = "../../docs/testing/screenshots/changeset-redesign";

async function capture(page: Page, name: string) {
  if (process.env.CHANGESET_SCREENSHOTS === "1") {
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

test("a new changeset can start from a selected repository branch", async ({ page }) => {
  await page.goto("/orgs/demo/changesets");
  await selectOption(page, page.getByRole("combobox", { name: "Initial branch (optional)" }), "release");
  await page.getByRole("textbox", { name: "Title", exact: true }).fill("Changeset from release");
  const creation = page.waitForRequest(request => request.method() === "POST" && new URL(request.url()).pathname.endsWith("/changesets"));
  await page.getByRole("button", { name: "New", exact: true }).click();
  expect((await creation).postDataJSON()).toEqual({ repository: "easyhaloo/agentforge", title: "Changeset from release", source_branch: "release" });
  await expect(page.getByRole("row").filter({ hasText: "Changeset from release" }).getByText("release → main")).toBeVisible();
});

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
