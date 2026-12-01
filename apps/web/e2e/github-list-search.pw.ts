import { expect, test as base, type Locator, type Page } from "@playwright/test";
import { installApiMocks } from "./support/api-mocks";

const test = base.extend<{ paginatedLists: boolean }>({ paginatedLists: [false, { option: true }] });
const changesets = "/orgs/demo/changesets";
const repository = "/orgs/demo/repositories/easyhaloo/agentforge";
const pullTitle = "Preserve revision review history";
const pullSearch = "Search pull requests...";
const captureDir = "../../docs/testing/screenshots/github-list-search";

async function capture(page: Page, filename: string, fromTop = false) {
  if (process.env.GITHUB_LIST_SEARCH_SCREENSHOTS === "1") {
    if (fromTop) await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `${captureDir}/${filename}.png`, fullPage: true, animations: "disabled" });
  }
}

function nextListRequest(page: Page, collection: "changesets" | "issues") {
  return page.waitForRequest(request => request.method() === "GET" && new URL(request.url()).pathname === `/api/v1/organizations/org-demo/${collection}`)
    .then(request => new URL(request.url()).searchParams);
}

test.beforeEach(async ({ page, paginatedLists }) => {
  await installApiMocks(page, { includeRedesignedPull: true, paginatedLists });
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

async function expectUnclippedMenu(panel: Locator, width: number, height: number) {
  await expect(panel).toBeVisible();
  await expect.poll(() => panel.evaluate((element, [width, height]) => {
    const { left, right, top, bottom } = element.getBoundingClientRect();
    // Hit-test all four corners. A clipped element can still report a full bounding box.
    return left >= 0 && right <= width && top >= 0 && bottom <= height
      && [left + 10, right - 10].every(x => [top + 10, bottom - 10].every(y => element.contains(document.elementFromPoint(x, y))));
  }, [width, height])).toBe(true);
}

test("Changesets reviewer and sort escape the list clipping and stay in the viewport", async ({ page }) => {
  await page.goto(`${changesets}?limit=1`);
  await expect(page.getByRole("link", { name: "Browser test baseline" })).toBeVisible();
  for (const name of ["Reviewer", "Sort"]) {
    const trigger = page.getByRole("button", { name, exact: true });
    await trigger.click();
    const dialog = page.getByRole("dialog", { name });
    await expectUnclippedMenu(dialog, 1280, 720);
    // The test list is short enough that the reviewer menu crosses its containing box.
    if (name === "Reviewer") {
      const box = page.locator(".changesets-list .af-box");
      await expect.poll(async () => {
        const menu = await dialog.boundingBox();
        const list = await box.boundingBox();
        return !!menu && !!list && (menu.y < list.y || menu.y + menu.height > list.y + list.height);
      }).toBe(true);
      await capture(page, "07-changesets-reviewer-unclipped");
    }
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
  }
});

test.describe("paginated lists", () => {
  test.use({ paginatedLists: true });

  for (const { name, path, collection, limit, laterPage, beforeTitle, rowSelector, titleSelector, metaSelector, menu } of [
    { name: "pull requests", path: `${repository}/pulls?q=is:open`, collection: "changesets", limit: 20, laterPage: 3,
      beforeTitle: pullTitle, rowSelector: ".af-pr-list__row", titleSelector: "h3", metaSelector: ".af-pr-list__meta", menu: "Sort" },
    { name: "changesets", path: `${changesets}?limit=2&q=kind:pr`, collection: "changesets", limit: 2, laterPage: 2,
      beforeTitle: pullTitle, rowSelector: ".changesets-table tbody tr", titleSelector: "b", metaSelector: ".changesets-table__meta", menu: "Sort" },
    { name: "issues", path: `${repository}/issues?q=state:open`, collection: "issues", limit: 30, laterPage: 3,
      beforeTitle: "Improve performance", rowSelector: ".issue-list-item", titleSelector: ".issue-title-link", metaSelector: ".issue-meta-row", menu: "Sort by" },
  ] as const) {
    test(`${name} paginate via URL offset, switch density, and fit at 320px`, async ({ page }) => {
      await page.goto(path);
      const pager = page.getByRole("navigation", { name: "Pagination" });
      const previous = pager.getByRole("button", { name: "Previous" });
      const next = pager.getByRole("button", { name: "Next" });
      const row = page.locator(rowSelector).first();
      const pageNumber = (number: number) => pager.getByRole("button", { name: `Page ${number}`, exact: true });
      const current = (number: number) => expect(pageNumber(number)).toHaveAttribute("aria-current", "page");
      await expect(previous).toBeDisabled();
      await expect(next).toBeEnabled();
      await current(1);
      await expect(page.getByText(beforeTitle, { exact: true })).toBeVisible();

      const request = nextListRequest(page, collection);
      await next.click();
      expect(Object.fromEntries(await request)).toMatchObject({ limit: String(limit), offset: String(limit) });
      const initialQuery = new URLSearchParams(path.split("?")[1]).get("q");
      await expect.poll(() => Object.fromEntries(new URL(page.url()).searchParams)).toMatchObject({
        offset: String(limit), q: initialQuery,
      });
      await current(2);
      await expect(page.getByText(beforeTitle, { exact: true })).toHaveCount(0);
      await expect(previous).toBeEnabled();
      await page.goBack();
      await current(1);
      await pageNumber(laterPage).click();
      await expect.poll(() => new URL(page.url()).searchParams.get("offset")).toBe(String((laterPage - 1) * limit));
      await page.reload();
      await current(laterPage);
      if (laterPage === 3) await expect(next).toBeDisabled();
      else await expect(pager.getByText("...", { exact: true })).toBeVisible();

      const normal = page.getByRole("button", { name: "Default display density" });
      const compact = page.getByRole("button", { name: "Compact display density" });
      await expect(normal).toHaveAttribute("aria-pressed", "true");
      await expect(row).toContainText(name === "issues" ? "Track workspace issue" : "Review workspace change");
      const defaultHeight = (await row.boundingBox())!.height;
      await compact.focus();
      await compact.press("Space");
      await expect(compact).toHaveAttribute("aria-pressed", "true");
      await expect.poll(async () => (await row.boundingBox())?.height ?? Infinity).toBeLessThan(defaultHeight);
      await expect.poll(async () => {
        const title = await row.locator(titleSelector).boundingBox();
        const meta = await row.locator(metaSelector).boundingBox();
        return !!title && !!meta && title.y < meta.y + meta.height && meta.y < title.y + title.height;
      }).toBe(true);
      await capture(page, `08-compact-${name.replaceAll(" ", "-")}-pagination`, true);
      await normal.click();
      await expect(normal).toHaveAttribute("aria-pressed", "true");
      await expect.poll(async () => (await row.boundingBox())?.height).toBe(defaultHeight);

      await page.emulateMedia({ colorScheme: "dark" });
      for (const width of [720, 320]) {
        await page.setViewportSize({ width, height: 844 });
        for (const toggle of [normal, compact]) {
          await toggle.click();
          await expect(toggle).toHaveAttribute("aria-pressed", "true");
          await expect(row).toBeVisible();
          await current(laterPage);
          await expect.poll(() => page.evaluate(viewportWidth => {
            const list = document.querySelector(".changesets-list .af-table-wrap");
            return {
              pageOverflow: Math.max(0, document.documentElement.scrollWidth - viewportWidth),
              tableOverflow: list ? list.scrollWidth - list.clientWidth : 0,
            };
          }, width)).toEqual({ pageOverflow: 0, tableOverflow: 0 });
          await expect.poll(async () => {
            const bounds = await pager.boundingBox();
            return !!bounds && bounds.x >= 0 && bounds.x + bounds.width <= width;
          }).toBe(true);
        }
      }
      await capture(page, `09-compact-${name.replaceAll(" ", "-")}-320-dark`, true);
      await page.getByRole("button", { name: menu, exact: true }).click();
      await expectUnclippedMenu(page.getByRole("dialog", { name: menu, exact: true }), 320, 844);
      if (name === "changesets") await capture(page, "10-changesets-sort-320-dark");

      await page.keyboard.press("Escape");
      await previous.click();
      const expectedOffset = laterPage === 2 ? null : String(limit);
      await expect.poll(() => new URL(page.url()).searchParams.get("offset")).toBe(expectedOffset);
    });
  }
});

test("showcase pagination demonstrates ellipsis and the single-page DataTable controls", async ({ page }) => {
  await page.goto("/dev/ui");
  const showcase = page.getByRole("region", { name: "List search and filters (demo)" });
  const pager = showcase.getByRole("navigation", { name: "Pagination" });
  await expect(pager.getByText("...", { exact: true })).toBeVisible();
  await pager.getByRole("button", { name: "Page 12" }).click();
  await expect(pager.getByRole("button", { name: "Page 12" })).toHaveAttribute("aria-current", "page");
  await expect(pager.getByRole("button", { name: "Next" })).toBeDisabled();
  await expect(showcase.getByText("Page 12 of 12")).toBeVisible();
  const tablePager = page.locator(".af-paginated-table").getByRole("navigation", { name: "Pagination" });
  await expect(tablePager.getByRole("button", { name: "Previous" })).toBeDisabled();
  await expect(tablePager.getByRole("button", { name: "Next" })).toBeDisabled();
});
