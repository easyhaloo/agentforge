import { expect, test, type Page } from "@playwright/test";
import { installApiMocks } from "./support/api-mocks";

const changesets = "/orgs/demo/changesets";
const repository = "/orgs/demo/repositories/easyhaloo/agentforge";
const pullTitle = "Preserve revision review history";
const pullSearch = "Search pull requests...";
const captureDir = "../../docs/testing/screenshots/github-list-search";

async function capture(page: Page, filename: string) {
  if (process.env.GITHUB_LIST_SEARCH_SCREENSHOTS === "1") {
    await page.screenshot({ path: `${captureDir}/${filename}.png`, fullPage: true, animations: "disabled" });
  }
}

function nextListRequest(page: Page, collection: "changesets" | "issues") {
  return page.waitForRequest(request => request.method() === "GET" && new URL(request.url()).pathname === `/api/v1/organizations/org-demo/${collection}`)
    .then(request => new URL(request.url()).searchParams);
}

test.beforeEach(async ({ page }) => {
  await installApiMocks(page, { includeRedesignedPull: true });
});

test("PR tabs, reviewer and sort share the search query and server filters", async ({ page }) => {
  await page.goto(`${repository}/pulls`);
  const link = page.getByRole("link", { name: new RegExp(pullTitle) });
  await expect(link).toBeVisible();
  await expect(link).toContainText("feature/revision-history → main");
  await expect(link).toContainText("All checks passed");
  await expect(link.locator("[aria-label='0 comments']")).toBeVisible();
  await expect(page.getByRole("button", { name: "Open 1", pressed: true })).toBeVisible();
  await capture(page, "01-pull-requests-light");

  const closed = nextListRequest(page, "changesets");
  await page.getByRole("button", { name: "Closed 0" }).click();
  expect(Object.fromEntries(await closed)).toMatchObject({ kind: "pr", state: "closed", repository: "easyhaloo/agentforge" });
  const input = page.getByRole("textbox", { name: pullSearch });
  await expect(input).toHaveValue("is:closed");
  await expect(page.getByText("No closed pull requests.")).toBeVisible();

  const filtered = nextListRequest(page, "changesets");
  await input.fill("is:open review:user-member sort:created-asc");
  await input.press("Enter");
  expect(Object.fromEntries(await filtered)).toMatchObject({ state: "open", reviewer: "user-member", sort: "created-asc" });
  await expect(link).toBeVisible();
  await page.getByRole("button", { name: "Reviews", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "Reviews" });
  await expect(panel.getByRole("button", { name: "Alex Developer", pressed: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(input).toHaveValue("is:open review:user-member sort:created-asc");
  await expect(link).toBeVisible();
});

test("Changesets split legacy links and typed qualifiers into API filters", async ({ page }) => {
  await page.goto(`${changesets}?kind=pr&repository=easyhaloo%2Fagentforge`);
  const row = page.getByRole("row").filter({ hasText: pullTitle });
  await expect(row).toBeVisible();
  const input = page.getByRole("textbox", { name: "Search ID, title or repository" });
  await expect(input).toHaveValue("kind:pr repo:easyhaloo/agentforge");
  await page.getByRole("button", { name: "Filter by repository" }).click();
  const repositoryMenu = page.getByRole("dialog", { name: "Filter by repository" });
  await expect(repositoryMenu.getByRole("button", { name: "easyhaloo/agentforge", pressed: true })).toBeVisible();
  await capture(page, "02-changesets-repository-filter");
  await page.keyboard.press("Escape");

  const filtered = nextListRequest(page, "changesets");
  await input.fill('history kind:pr repo:"easyhaloo/agentforge" reviewer:user-member author:user-member-author sort:created-desc');
  await input.press("Enter");
  expect(Object.fromEntries(await filtered)).toMatchObject({ q: "history", kind: "pr", repository: "easyhaloo/agentforge", reviewer: "user-member", author: "user-member-author", sort: "created-desc", offset: "0" });
  await expect(row).toBeVisible();
  await page.getByRole("button", { name: "Sort", exact: true }).click();
  const sort = page.getByRole("dialog", { name: "Sort" });
  await expect(sort.getByRole("button", { name: "Newest", pressed: true })).toBeVisible();
  await sort.getByRole("button", { name: "Oldest" }).click();
  await expect(input).toHaveValue(/sort:created-asc$/);
  await page.reload();
  await expect(input).toHaveValue(/sort:created-asc$/);
  await expect(row).toBeVisible();
});

test("Issue labels support keyboard navigation, focus restoration and bidirectional sync", async ({ page }) => {
  await page.goto(`${repository}/issues?state=all`);
  const input = page.getByRole("textbox", { name: "Search issues..." });
  const trigger = page.getByRole("button", { name: "Filter by label" });
  await expect(page.getByRole("link", { name: "Fix login redirect bug" })).toBeVisible();
  await trigger.focus();
  await trigger.press("Enter");
  const panel = page.getByRole("dialog", { name: "Filter by label" });
  const optionSearch = panel.getByRole("textbox", { name: "Search options" });
  await expect(optionSearch).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(panel.getByRole("button", { name: "bug", exact: true })).toBeFocused();
  await page.keyboard.press("End");
  await expect(panel.getByRole("button", { name: "Clear filter" })).toBeFocused();
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowUp");
  await expect(panel.getByRole("button", { name: "Clear filter" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(panel).toHaveCount(0);

  const request = nextListRequest(page, "issues");
  await trigger.press("Enter");
  await optionSearch.fill("bug");
  await optionSearch.press("ArrowDown");
  await page.keyboard.press("Enter");
  expect((await request).get("labels")).toBe("bug");
  await expect(trigger).toBeFocused();
  await expect(input).toHaveValue("state:all label:bug");
  await expect(page.getByRole("link", { name: "Fix login redirect bug" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Update documentation" })).toHaveCount(0);

  const typed = nextListRequest(page, "issues");
  await input.fill('state:closed label:"documentation"');
  await input.press("Enter");
  expect(Object.fromEntries(await typed)).toMatchObject({ state: "closed", labels: "documentation" });
  await expect(page.getByRole("link", { name: "Update documentation" })).toBeVisible();
  await trigger.click();
  await expect(panel.getByRole("button", { name: "documentation", exact: true, pressed: true })).toBeVisible();
  await capture(page, "03-issues-label-filter");
});

for (const { path, trigger, screenshot } of [
  { path: `${repository}/pulls`, trigger: "Reviews", screenshot: "04-pull-requests-320-dark" },
  { path: changesets, trigger: "Filter by repository", screenshot: "05-changesets-320-dark" },
  { path: `${repository}/issues`, trigger: "Filter by label", screenshot: "06-issues-320-dark" },
]) {
  test(`320px dark viewport fits the toolbar and popup at ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 844 });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto(path);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator(".af-list-filter")).toBeVisible();
    await expect(page.locator(".af-qualifier-search")).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.getByRole("button", { name: trigger, exact: true }).click();
    const panel = page.getByRole("dialog", { name: trigger });
    await expect(panel).toBeVisible();
    await expect.poll(async () => {
      const bounds = await panel.boundingBox();
      return !!bounds && bounds.x >= 0 && bounds.x + bounds.width <= 320 && bounds.y >= 0 && bounds.y + bounds.height <= 844;
    }).toBe(true);
    await capture(page, screenshot);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: trigger, exact: true })).toBeFocused();
  });
}
