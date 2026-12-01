import { execFileSync, spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import type { AccountContext, PullRequestRequiredWorkflows, RepositoryAction, StoredChangeset } from "../src/shared/api/identity";
import type { Pipeline, Run } from "../src/shared/api/pipelines";
import { selectOption } from "./support/select-option";

const origin = process.env.AGENTFORGE_TEST_ORIGIN;
const workerPath = process.env.AGENTFORGE_TEST_PIPELINE_WORKER;
const screenshotDir = process.env.AGENTFORGE_ALIGNMENT_SCREENSHOTS;

async function api<T>(page: Page, path: string, body?: object): Promise<T> {
  const response = await page.evaluate(async ({ path, body }) => {
    const csrf = document.cookie.split("; ").find(cookie => cookie.startsWith("__Host-agentforge_csrf="))?.split("=")[1] ?? "";
    const reply = await fetch(path, body === undefined ? undefined : {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": decodeURIComponent(csrf) },
      body: JSON.stringify(body),
    });
    return { status: reply.status, text: await reply.text() };
  }, { path, body });
  // Keep the temporary Git credential out of test output.
  expect(response.status, path).toBeGreaterThanOrEqual(200);
  expect(response.status, path).toBeLessThan(300);
  return response.text ? JSON.parse(response.text) as T : undefined as T;
}

test("push and PR runs link Actions, commits and revision checks", async ({ page }, testInfo) => {
  test.skip(!origin || !workerPath, "Requires local Git HTTP, API, PostgreSQL and pipeline worker");
  test.setTimeout(120_000);
  const local = new URL(origin!);
  expect(["localhost", "127.0.0.1", "[::1]"]).toContain(local.hostname);
  await page.goto(`${local.origin}/register`);
  const password = randomUUID();
  await page.locator('[name=email]').fill(`alignment-${randomUUID()}@example.test`);
  await page.locator('[name=displayName]').fill("Alignment QA");
  await page.locator('[name=password]').fill(password);
  await page.locator('[name=confirmPassword]').fill(password);
  await page.locator('button[type=submit]').click();
  await expect(page).toHaveURL(/\/orgs\/[^/]+\/changesets$/);
  const orgPath = new URL(page.url()).pathname.replace(/\/changesets$/, "");
  const { organizations: [org] } = await api<AccountContext>(page, "/api/v1/me");
  const orgAPI = `/api/v1/organizations/${org.id}`;
  await page.goto(`${orgPath}/repositories/new`);
  await page.getByLabel("Repository name", { exact: true }).fill("actions-checks");
  await page.getByRole("switch", { name: /Add a README/ }).press("Space");
  await page.getByRole("button", { name: "New repository", exact: true }).click();
  await expect(page).toHaveURL(/\/repositories\/[^/]+\/actions-checks$/);
  const repoPath = new URL(page.url()).pathname;
  const repository = repoPath.split("/repositories/")[1];
  const repoAPI = `${orgAPI}/repositories/${repository}`;
  const actions = `${repoPath}/actions`;
  for (const name of ["build_verification", "review_policy", "release_review"]) {
    const flow = await api<Pipeline>(page, `${orgAPI}/pipelines?${new URLSearchParams({ repository })}`, {
      apiVersion: "agentforge.dev/v1", name,
      stages: [{ id: "verify", jobs: [{ id: "checks", steps: [{ id: "approve", uses: "control/approval@v1" }] }] }],
    });
    await api(page, `${orgAPI}/pipelines/${flow.id}/publish`, { revision: flow.revision });
    if (name === "build_verification") {
      await page.goto(`${actions}?workflow=${flow.id}`);
      await page.getByRole("button", { name: "Triggers" }).click();
      const triggers = page.getByRole("dialog", { name: "Triggers" });
      await selectOption(page, triggers.getByRole("combobox", { name: "Event" }), "Push");
      await triggers.getByLabel("Branch pattern").fill("feat/*");
      await triggers.getByRole("button", { name: "Enable trigger" }).click();
      await expect(triggers.getByText(/Push.*feat\/\*/)).toBeVisible();
      await triggers.getByRole("button", { name: "Close", exact: true }).click();
    } else {
      await api(page, `${orgAPI}/pipelines/${flow.id}/triggers`, { kind: "changeset_revision", version: 1 });
    }
  }

  const credential = await api<{ username: string; token: string }>(page, `${repoAPI}/git-credentials`, { scope: "write" });
  const checkout = testInfo.outputPath("checkout");
  const askpass = testInfo.outputPath("git-askpass");
  writeFileSync(askpass, '#!/bin/sh\ncase "$1" in *Username*) printf "%s\\n" "$AF_TEST_USER" ;; *) printf "%s\\n" "$AF_TEST_TOKEN" ;; esac\n', { mode: 0o700 });
  const git = (...args: string[]) => execFileSync("git", ["-c", "credential.helper=", "-c", "user.name=Alignment QA", "-c", "user.email=qa@example.test", ...args], {
    env: { ...process.env, GIT_ASKPASS: askpass, GIT_TERMINAL_PROMPT: "0", AF_TEST_USER: credential.username, AF_TEST_TOKEN: credential.token },
    encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"],
  }).trim();
  git("clone", `${local.origin}/git/${org.id}/${repository}.git`, checkout);
  const branch = "feat/actions-checks";
  git("-C", checkout, "switch", "-c", branch);
  writeFileSync(resolve(checkout, "verification.txt"), "Actions and checks verification\n");
  git("-C", checkout, "add", "verification.txt");
  const subject = "Verify Actions and checks";
  git("-C", checkout, "commit", "-m", subject);
  const sha = git("-C", checkout, "rev-parse", "HEAD");
  git("-C", checkout, "push", "origin", `HEAD:refs/heads/${branch}`, "HEAD:refs/heads/docs/actions-checks");
  const listRuns = async () => (await api<{ items: RepositoryAction[] }>(page, `${repoAPI}/actions`)).items;
  await expect.poll(async () => (await listRuns()).map(run => [run.event, run.branch]), { timeout: 20_000 }).toEqual([["push", branch]]);
  const [push] = await listRuns();
  expect(push).toMatchObject({ sha, commit_subject: subject });
  const title = "Link workflow runs with revision checks";
  const pull = await api<StoredChangeset>(page, `${orgAPI}/changesets`, {
    repository, title, base_branch: "main", source_branch: branch, expected_head_sha: sha, description: "Check navigation and status for this revision.", draft: false,
  });
  const pullID = pull.changeset.id;
  const checksPath = `${repoPath}/pulls/${pullID}/checks`;
  const revisionChecks = () => api<PullRequestRequiredWorkflows>(page, `${orgAPI}/changesets/${pullID}/pull-request/required-workflows`);
  await expect.poll(async () => (await revisionChecks()).runs.length, { timeout: 20_000 }).toBe(3);
  const revisionRuns = (await revisionChecks()).runs;
  const review = revisionRuns.find(run => run.name === "review_policy")!;
  const env = { ...process.env, PIPELINE_RUNNER_TOKEN: randomBytes(32).toString("hex") };
  execFileSync(workerPath!, ["register", org.id, "control/approval@v1"], { env, stdio: "ignore" });
  const worker = spawn(workerPath!, [], { env, stdio: "ignore" });
  const stopped = once(worker, "exit");
  try {
    for (const [id, approved] of [[push.id, true], [review.run_id, false]] as const) {
      const runPath = `${orgAPI}/pipeline-runs/${id}`;
      await expect.poll(async () => (await api<Run>(page, runPath)).stepStatuses?.approve, { timeout: 20_000 }).toBe("waiting");
      await api(page, `${runPath}/steps/approve/decision`, { approved });
    }
    await expect.poll(async () => (await revisionChecks()).runs.map(run => run.status).sort()).toEqual(["failed", "running", "succeeded"]);
  } finally {
    worker.kill();
    await stopped;
  }

  async function capture(name: string, target: Locator) {
    for (const scheme of ["light", "dark"] as const) {
      for (const width of [1440, 320]) {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
        await page.setViewportSize({ width, height: width === 320 ? 900 : 1000 });
        await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
        await target.scrollIntoViewIfNeeded();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        const filename = `${name}-${scheme}-${width}.png`;
        if (screenshotDir) await page.screenshot({ path: resolve(screenshotDir, filename), animations: "disabled" });
      }
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.emulateMedia({ colorScheme: "light" });
  }

  await page.goto(actions);
  const rows = page.locator(".repo-actions-run");
  await expect(rows).toHaveCount(3);
  await expect(rows.getByRole("link", { name: subject, exact: true })).toBeVisible();
  const prLink = rows.getByRole("link", { name: `PR #${pull.pull_number}`, exact: true }).first();
  await expect(prLink).toBeVisible();
  await capture("actions", rows.first());
  await prLink.click();
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  await page.goto(actions);
  await rows.getByRole("link", { name: sha.slice(0, 7), exact: true }).first().click();
  await expect(page).toHaveURL(new RegExp(`change=${sha}`));
  await expect(page.getByRole("button", { name: /Checks.*Failed/ })).toBeVisible();
  await page.goto(actions);
  await rows.getByRole("link", { name: branch, exact: true }).first().click();
  await expect(page).toHaveURL(/ref=refs%2Fheads%2Ffeat%2Factions-checks/);
  await page.goto(`${repoPath}?${new URLSearchParams({ ref: `refs/heads/${branch}`, view: "commits" })}`);
  const badge = page.getByRole("button", { name: /Checks.*Failed/ });
  await badge.focus();
  await badge.press("Enter");
  const popover = page.getByRole("dialog", { name: "Checks" });
  await expect(popover.getByText("build_verification")).toBeVisible();
  await capture("commit-popover", popover);
  await page.keyboard.press("Escape");
  await expect(popover).toBeHidden();
  await expect(badge).toBeFocused();
  await badge.press("Space");
  await popover.getByRole("link", { name: "Details for build_verification" }).click();
  await expect(page).toHaveURL(new RegExp(`/pipeline-runs/${push.id}`));

  await page.goto(checksPath);
  const all = page.locator(".pull-all-checks");
  await expect(all.getByText("Succeeded", { exact: true })).toBeVisible();
  await expect(all.getByText("Failed", { exact: true })).toBeVisible();
  await expect(all.getByText("Running", { exact: true })).toBeVisible();
  await capture("pr-checks", all);
  const reviewRow = all.getByRole("listitem").filter({ hasText: "review_policy" });
  await reviewRow.getByRole("link", { name: "Details for review_policy" }).click();
  await expect(page).toHaveURL(new RegExp(`/pipeline-runs/${review.run_id}\\?from=`));
  await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Pull requests" }).click();
  await expect(page).toHaveURL(checksPath);
  await page.goto(`${repoPath}/pulls/${pullID}/commits`);
  await capture("pr-commits", page.getByRole("button", { name: /Checks.*Failed/ }));
  await page.goto(`${repoPath}/pulls`);
  await capture("pr-list", page.getByRole("img", { name: /Checks.*Failed/ }));
  await page.goto(checksPath);
  await reviewRow.getByRole("button", { name: "Re-run", exact: true }).click();
  await expect(reviewRow.getByRole("link", { name: "View new run" })).toBeVisible();
  await expect.poll(async () => (await revisionChecks()).runs.filter(run => run.event === "rerun").length).toBe(1);
});
