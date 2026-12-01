import { expect, test } from "@playwright/test";
import { installApiMocks } from "./support/api-mocks";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.clear());
});

test.describe("Login Page", () => {
  test("renders login form with all elements", async ({ page }, testInfo) => {
    await installApiMocks(page, { signedOut: true });
    await page.goto("/login");

    // Verify page title and form elements
    await expect(page.getByRole("heading", { name: "Sign in to AgentForge" })).toBeVisible();
    await expect(page.getByLabel("Email address")).toBeVisible();
    await expect(page.locator('input[name="password"]')).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();

    // Verify registration link
    await expect(page.getByText("Don't have an account?")).toBeVisible();
    await expect(page.getByRole("link", { name: "Sign up", exact: true })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("auth-login.png"), fullPage: true, animations: "disabled" });
  });

  test("the login background adapts to the theme, respects reduced motion, and fits a narrow viewport", async ({ page }, testInfo) => {
    await installApiMocks(page, { signedOut: true });
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "no-preference" });
    await page.goto("/login");

    const login = page.getByRole("main", { name: "Sign in to AgentForge" });
    const canvas = login.locator("canvas");
    const animationNames = () => login.evaluate(element =>
      ["::before", "::after"].map(layer => getComputedStyle(element, layer).animationName),
    );
    const hasParticleColors = (colors: [number, number, number][]) => canvas.evaluate((element, rgb) => {
      const { width, height } = element as HTMLCanvasElement;
      const pixels = (element as HTMLCanvasElement).getContext("2d")!.getImageData(0, 0, width, height).data;
      return rgb.every(([r, g, b]) => {
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i + 3] > 120 && Math.abs(pixels[i] - r) < 8 &&
              Math.abs(pixels[i + 1] - g) < 8 && Math.abs(pixels[i + 2] - b) < 8) return true;
        }
        return false;
      });
    }, colors);

    await expect(login).toHaveCSS("background-color", "rgb(5, 6, 8)");
    await expect(canvas).toBeVisible();
    await expect.poll(() => hasParticleColors([[226, 184, 107], [207, 216, 227]])).toBe(true);
    expect(await animationNames()).toEqual(["login-ambient-in", "auth-ambient-drift"]);
    await expect(login.locator(".auth-shell__card")).toHaveCSS("opacity", "1");
    await page.screenshot({ path: testInfo.outputPath("auth-ambient-dark.png") });

    await page.emulateMedia({ colorScheme: "light" });
    await expect(login).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await expect.poll(() => hasParticleColors([[138, 90, 18], [51, 65, 85]])).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("auth-ambient-light.png") });

    await page.setViewportSize({ width: 320, height: 568 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect.poll(animationNames).toEqual(["none", "none"]);
    await expect(canvas).toBeHidden();
    await expect.poll(() => canvas.evaluate(element => {
      const canvas = element as HTMLCanvasElement;
      const pixels = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
      return pixels.some(value => value !== 0);
    })).toBe(false);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await page.getByRole("button", { name: "Show password" }).click();
    await expect(page.locator('input[name="password"]')).toHaveAttribute("type", "text");
  });

  test("successful login redirects to default page", async ({ page }) => {
    await installApiMocks(page, { signedOut: true });
    await page.goto("/login");

    // Fill login form
    await page.locator('input[name="email"]').fill("test@example.com");
    await page.locator('input[name="password"]').fill("password123");

    // Click login
    await page.getByRole("button", { name: "Sign in" }).click();

    // Verify successful redirect
    await expect(page).toHaveURL("/orgs/demo/changesets");
  });

  test("successful login with return URL redirects correctly", async ({ page }) => {
    await installApiMocks(page, { signedOut: true });
    const destination = "/orgs/demo/projects?view=open#list";
    await page.goto(`/login?${new URLSearchParams({ return: destination })}`);

    await page.locator('input[name="email"]').fill("test@example.com");
    await page.locator('input[name="password"]').fill("password123");
    await page.getByRole("button", { name: "Sign in" }).click();

    // Verify redirect to return URL
    await expect(page).toHaveURL(destination);
  });

  test("login failure shows error message", async ({ page }) => {
    await installApiMocks(page, { signedOut: true });
    await page.goto("/login");

    await page.locator('input[name="email"]').fill("wrong@example.com");
    await page.locator('input[name="password"]').fill("wrongpassword");
    await page.getByRole("button", { name: "Sign in" }).click();

    // Verify error message displays
    await expect(page.getByRole("alert")).toContainText(/Invalid/i);

    // Verify still on login page
    await expect(page).toHaveURL(/\/login/);
  });

  test("empty email shows validation error", async ({ page }) => {
    await installApiMocks(page, { signedOut: true });
    await page.goto("/login");

    await page.locator('input[name="password"]').fill("password123");
    await page.getByRole("button", { name: "Sign in" }).click();

    // Verify error message
    await expect(page.getByRole("alert")).toBeVisible();
  });

  test("empty password shows validation error", async ({ page }) => {
    await installApiMocks(page, { signedOut: true });
    await page.goto("/login");

    await page.locator('input[name="email"]').fill("test@example.com");
    await page.getByRole("button", { name: "Sign in" }).click();

    // Verify error message
    await expect(page.getByRole("alert")).toBeVisible();
  });

  test("authenticated user visiting login page redirects away", async ({ page }) => {
    await installApiMocks(page); // Default logged in
    await page.goto("/login");

    // Verify auto redirect away from login page
    await expect(page).not.toHaveURL(/\/login/);
  });

  test("navigation to registration page works", async ({ page }) => {
    await installApiMocks(page, { signedOut: true });
    await page.goto("/login");

    await page.getByRole("link", { name: "Sign up", exact: true }).click();

    await expect(page).toHaveURL(/\/register/);
  });
});

test("the local password reset completes from login and preserves the return path at 320px", async ({ page }, testInfo) => {
  await installApiMocks(page, { signedOut: true });
  const returnQuery = new URLSearchParams({ return: "/projects?view=open#list" });
  await page.goto(`/login?${returnQuery}`);
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(page).toHaveURL(`/forgot-password?${returnQuery}`);
  await expect(page.getByRole("main", { name: "Reset your password" })).toBeVisible();
  await expect(page.getByText("Local demo only. No reset email will be sent.")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("auth-forgot-password.png"), fullPage: true, animations: "disabled" });
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

  await page.getByRole("textbox", { name: "Email address" }).fill("person@example.com");
  await page.getByRole("button", { name: "Simulate sending reset email" }).click();
  const success = page.getByRole("status");
  await expect(success).toHaveText(/Reset email simulated\. No email was sent\./);
  expect(await success.evaluate((element) => element.parentElement!.getBoundingClientRect().right - element.getBoundingClientRect().right)).toBeGreaterThan(0);
  await page.getByRole("link", { name: "Back to sign in" }).click();
  await expect(page).toHaveURL(`/login?${returnQuery}`);
});
