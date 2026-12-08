import { expect, test } from "@playwright/test";
import { themeColor } from "./support/theme-color";
import { installApiMocks } from "./support/api-mocks";

test.beforeEach(async ({ page }) => {
  await page.goto("/e2e-harness.html");
});

test("the showcase commit preview and checks support pointer and keyboard interaction", async ({ page }) => {
  await installApiMocks(page);
  await page.goto("/dev/ui");
  const example = page.getByRole("region", { name: "Latest commit" });
  const subject = example.getByRole("link", { name: "Align repository navigation" });
  const preview = example.getByRole("group", { name: "Commit preview" });
  const pull = preview.getByRole("link", { name: "Pull request #184" });
  await subject.hover();
  await expect(preview).toBeVisible();
  await pull.hover();
  await expect(pull).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(preview).toBeHidden();

  await expect(example.getByRole("link", { name: "693 Commits" })).toBeVisible();
  const checks = example.getByRole("button", { name: "Checks · Passed" });
  const dialog = example.getByRole("dialog", { name: "Checks" });
  await checks.press("Enter");
  await expect(dialog.getByRole("link", { name: "Details for CI / build" })).toBeFocused();
  await expect(dialog.getByText("Passed", { exact: true })).toHaveCount(2);
  await page.keyboard.press("Escape");
  await expect(checks).toBeFocused();
  await expect(dialog).toBeHidden();
  await checks.press("Enter");
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("link", { name: "Details for CI / e2e" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(example.getByRole("link", { name: "e491d28" })).toBeFocused();
  await expect(dialog).toBeHidden();

  await page.evaluate(() => localStorage.setItem("agentforge-language", "zh-CN"));
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 320, height: 844 });
  await page.reload();
  const chineseExample = page.getByRole("region", { name: "最近提交" });
  await expect(chineseExample.getByRole("link", { name: "693 次提交" })).toBeVisible();
  const narrowSubject = chineseExample.getByRole("link", { name: "统一仓库导航" });
  const narrowPreview = chineseExample.getByRole("group", { name: "提交预览" });
  await narrowSubject.hover();
  await expect(narrowPreview).toBeVisible();
  const subjectBox = (await narrowSubject.boundingBox())!;
  const previewBox = (await narrowPreview.boundingBox())!;
  expect(previewBox.y - (subjectBox.y + subjectBox.height)).toBeLessThanOrEqual(10);
  await page.mouse.move(subjectBox.x + subjectBox.width / 2, previewBox.y + 4, { steps: 16 });
  await narrowPreview.getByRole("link", { name: /#184/ }).hover();
  await expect(narrowPreview).toBeVisible();
  await chineseExample.getByRole("button", { name: "检查 · 已通过" }).press("Enter");
  const box = await chineseExample.getByRole("dialog", { name: "检查" }).boundingBox();
  expect(box?.x).toBeGreaterThanOrEqual(0);
  expect(box && box.x + box.width).toBeLessThanOrEqual(320);
});

test("the showcase composes the shared commit detail and diff controls", async ({ page }) => {
  await installApiMocks(page);
  await page.goto("/dev/ui");
  await expect(page.getByRole("heading", { name: "Commit e491d28" })).toBeVisible();
  await page.getByRole("button", { name: "3 people" }).click();
  await expect(page.getByRole("region", { name: "Commit authors" })).toContainText("Sam Rivera");
  await page.keyboard.press("Escape");
  const tree = page.getByRole("navigation", { name: "Changed file tree" });
  await expect(tree.getByText(".github/workflows", { exact: true })).toBeVisible();
  const file = ".github/workflows/verify.yml";
  await page.getByRole("button", { name: `Collapse ${file}` }).click();
  await expect(page.getByText("name: verify", { exact: true })).toBeHidden();
  await tree.getByRole("link", { name: /verify.yml/ }).click();
  await expect(page.getByText("name: verify", { exact: true })).toBeVisible();
});

test("modal traps focus, closes with Escape, and restores the opener", async ({ page }) => {
  const opener = page.getByRole("button", { name: "Open modal" });
  await opener.click();

  const dialog = page.getByRole("dialog", { name: "Browser test modal" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Close dialog" })).toBeFocused();

  await page.getByTestId("outside-focus-target").evaluate((element: HTMLElement) => element.focus());
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Close dialog" })).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
});

test("modal closes on backdrop click", async ({ page }) => {
  await page.getByRole("button", { name: "Open modal" }).click();
  await expect(page.getByRole("dialog", { name: "Browser test modal" })).toBeVisible();
  await page.locator(".af-modal-backdrop").click({ position: { x: 8, y: 8 } });
  await expect(page.getByRole("dialog", { name: "Browser test modal" })).toBeHidden();
});

test("drawer traps focus and closes with Escape", async ({ page }) => {
  const opener = page.getByRole("button", { name: "Open drawer" });
  await opener.click();
  const drawer = page.getByRole("dialog", { name: "Browser test drawer" });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole("heading", { name: "Browser test drawer" })).toBeVisible();

  // Wait for drawer to be fully visible (animation class applied)
  await expect(drawer).toHaveClass(/af-drawer--visible/);

  await page.getByTestId("outside-focus-target").evaluate((element: HTMLElement) => element.focus());
  await page.keyboard.press("Shift+Tab");
  await expect(drawer.getByRole("button", { name: "Drawer action" })).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(opener).toBeFocused();
});

test("popover closes with Escape and restores trigger focus", async ({ page }) => {
  const trigger = page.getByRole("button", { name: "Open popover" });
  await trigger.click();
  const popover = page.getByRole("dialog", { name: "Browser test popover" });
  await expect(popover).toBeVisible();
  await expect(popover.getByRole("button", { name: "Popover action" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(popover).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("tabs support arrow-key navigation and update the selected tab", async ({ page }) => {
  const overview = page.getByRole("tab", { name: "Overview" });
  await overview.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Activity" })).toBeFocused();
  await expect(page.getByRole("tab", { name: "Activity" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("active-tab")).toHaveText("Active tab: activity");
});

test("command palette filters destinations and navigates on selection", async ({ page }) => {
  const location = page.getByTestId("navigation-result");
  await expect(location).toHaveText("Location: /harness");
  await page.getByRole("button", { name: "Open command palette" }).click();
  const dialog = page.getByRole("dialog", { name: "Search or jump to" });
  await expect(dialog).toBeVisible();
  const search = dialog.getByRole("combobox", { name: "Search or jump to" });
  await search.fill("Overview");
  const result = dialog.getByRole("option", { name: "Overview", exact: true }).first();
  await expect(result).toBeVisible();
  await result.click();
  await expect(dialog).toBeHidden();
  await expect(location).toHaveText("Location: /");

  // Outside the application shell there is no selected organization, so organization pages use the `current` alias.
  await page.getByRole("button", { name: "Open command palette" }).click();
  await search.fill("Changesets");
  await dialog.getByRole("option", { name: "Changesets", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(location).toHaveText("Location: /orgs/current/changesets");
});

test("drawer slides in with animation when opened", async ({ page }) => {
  const opener = page.getByRole("button", { name: "Open drawer" });
  const drawer = page.getByRole("dialog", { name: "Browser test drawer" });

  // Drawer should not be visible initially
  await expect(drawer).toBeHidden();

  // Open the drawer
  await opener.click();

  // Drawer should become visible but start with transform (off-screen)
  await expect(drawer).toBeVisible();

  // Check that drawer has the animation class applied
  await expect(drawer).toHaveClass(/af-drawer--visible/);

  // Wait for animation to complete (300ms + buffer)
  await page.waitForTimeout(400);

  // Drawer should be fully visible with no transform offset
  const transform = await drawer.evaluate((el) => getComputedStyle(el).transform);
  // Transform should be 'none' or 'matrix(1, 0, 0, 1, 0, 0)' when fully visible
  expect(transform === 'none' || transform === 'matrix(1, 0, 0, 1, 0, 0)').toBeTruthy();
});

test("drawer slides out with animation when closed", async ({ page }) => {
  const opener = page.getByRole("button", { name: "Open drawer" });
  const drawer = page.getByRole("dialog", { name: "Browser test drawer" });

  // Open drawer and wait for animation
  await opener.click();
  await expect(drawer).toBeVisible();
  await page.waitForTimeout(400);

  // Close the drawer
  await page.keyboard.press("Escape");

  // Drawer should still be visible briefly during exit animation
  await expect(drawer).toBeVisible();

  // After a short delay, drawer should still be animating
  await page.waitForTimeout(100);
  await expect(drawer).toBeVisible();

  // After full animation duration (350ms), drawer should be hidden
  await page.waitForTimeout(300);
  await expect(drawer).toBeHidden();
});

test("drawer backdrop fades in and out with animation", async ({ page }) => {
  const opener = page.getByRole("button", { name: "Open drawer" });
  const backdrop = page.locator(".af-drawer-backdrop");

  // Open drawer
  await opener.click();
  await expect(backdrop).toBeVisible();

  // Backdrop should have visible class for animation
  await expect(backdrop).toHaveClass(/af-drawer-backdrop--visible/);

  // Wait for fade-in animation
  await page.waitForTimeout(350);

  // Check backdrop opacity is near 1
  const opacity = await backdrop.evaluate((el) => getComputedStyle(el).opacity);
  expect(parseFloat(opacity)).toBeGreaterThan(0.9);

  // Close drawer
  await page.keyboard.press("Escape");

  // Wait for fade-out animation to complete
  await page.waitForTimeout(400);
  await expect(backdrop).toBeHidden();
});

test("a closing drawer stops taking clicks on the page behind it", async ({ page }) => {
  const opener = page.getByRole("button", { name: "Open drawer" });
  await opener.click();
  await expect(page.getByRole("dialog", { name: "Browser test drawer" })).toBeVisible();

  await page.keyboard.press("Escape");

  // The drawer stays on screen while it fades out, but it must not swallow the clicks of the page behind it.
  const backdrop = page.locator(".af-drawer-backdrop");
  await expect(backdrop).toHaveAttribute("inert", "");
  await expect(backdrop).toHaveCSS("pointer-events", "none");

  // The click lands on the page behind while the drawer is still mounted.
  await page.getByTestId("outside-focus-target").click();
  await expect(page.locator(".af-drawer")).toHaveCount(1);
});

test("drawer respects prefers-reduced-motion", async ({ page }) => {
  // Set reduced motion preference using Playwright's emulateMedia
  await page.emulateMedia({ reducedMotion: 'reduce' });

  // Navigate to page with reduced motion setting
  await page.goto("/e2e-harness.html");

  const opener = page.getByRole("button", { name: "Open drawer" });
  const drawer = page.getByRole("dialog", { name: "Browser test drawer" });

  // Open drawer
  await opener.click();
  await expect(drawer).toBeVisible();

  // With reduced motion, drawer should appear without animation
  // The transition property should be 'none' or contain '0s' when disabled by media query
  const transition = await drawer.evaluate((el) => {
    const style = getComputedStyle(el);
    return style.transition;
  });

  // Check if transition is effectively disabled (contains 'none' or all durations are 0s)
  const hasNoTransition = transition === 'none' ||
                          transition === 'all 0s ease 0s' ||
                          !transition.match(/[0-9.]+[a-z]+(?!.*0s)/); // No non-zero duration

  expect(hasNoTransition).toBeTruthy();
});

for (const [language, names] of [["en-US", ["Info", "Success", "Warning", "Error"]], ["zh-CN", ["信息", "成功", "警告", "错误"]]] as const) {
  test(`showcase Toast variants use semantic colors and keyboard dismissal in ${language}`, async ({ page }) => {
    await installApiMocks(page);
    await page.evaluate(lang => localStorage.setItem("agentforge-language", lang), language);
    await page.goto("/dev/ui");
    const tokens = ["accent", "success", "attention", "danger"];
    for (const [index, name] of names.entries()) {
      const trigger = page.getByRole("button", { name, exact: true });
      await trigger.click();
      const toast = page.locator(".af-notification").filter({ has: page.locator("strong", { hasText: name }) });
      await expect(toast).toHaveRole(index === 3 ? "alert" : "status");
      await expect(toast).toHaveCSS("font-size", "14px");
      await expect(toast).toHaveCSS("border-radius", "6px");
      await expect(toast.locator("strong")).toHaveCSS("font-weight", "600");
      const icon = toast.locator(".af-notification__icon");
      await expect(icon).toHaveCSS("background-color", await themeColor(page, `--bgColor-${tokens[index]}-emphasis`));
      await expect(icon).toHaveCSS("color", await themeColor(page, "--fgColor-onEmphasis"));
      expect(await icon.evaluate(node => node.clientHeight)).toBe(await toast.evaluate(node => node.clientHeight));
      const close = toast.getByRole("button", { name: language === "en-US" ? "Dismiss notification" : "关闭通知" });
      await page.keyboard.press("Tab");
      await close.focus();
      await expect(close).toHaveCSS("outline-style", "solid");
      await close.press("Enter");
      await expect(toast).toBeHidden();
    }
  });
}
