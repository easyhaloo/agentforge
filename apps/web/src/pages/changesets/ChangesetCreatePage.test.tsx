import "@testing-library/jest-dom/vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import { StrictMode } from "react";
import { APIError } from "../../shared/api/errors";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import i18n from "../../locales";
import {
  changesetAPI, repositoryAPI, repositoryPreviewAPI,
  type OrganizationSummary, type PullRequestComparison, type RepositoryMetadata, type RepositoryPreviewRefs,
} from "../../shared/api/identity";
import { ChangesetCreatePage } from "./ChangesetCreatePage";

const organization: OrganizationSummary = { id: "org-demo", slug: "demo", name: "Demo", role: "owner" };
const timestamp = "2026-01-01T00:00:00Z";
const web: RepositoryMetadata = {
  organization_id: organization.id, slug: "demo/web", default_branch: "trunk", created_by: "dev",
  created_at: timestamp, updated_at: timestamp,
};
const api: RepositoryMetadata = { ...web, slug: "demo/api", default_branch: "stable" };
const feature = "feature/search";
const followup = "feature/filter";

function refs(repo: RepositoryMetadata): RepositoryPreviewRefs {
  return {
    repository: repo.slug, default_branch: repo.default_branch, resolved_commit_sha: "base",
    items: [
      { kind: "branch", name: repo.default_branch, sha: "base" },
      { kind: "branch", name: feature, sha: "search" },
      { kind: "branch", name: followup, sha: "filter" },
      { kind: "tag", name: "v1", sha: "release" },
    ],
  };
}

function comparison(subject: string, repository = web.slug): PullRequestComparison {
  return {
    repository, base_sha: "base", head_sha: "head", commits_truncated: false,
    patch: "diff --git a/notes.txt b/notes.txt\n--- a/notes.txt\n+++ b/notes.txt\n@@ -1 +1 @@\n-old\n+new\n",
    commits: [
      { sha: "head", parents: ["older"], author: "dev", authored_at: "2026-01-02T00:00:00Z", subject },
      { sha: "older", parents: ["base"], author: "dev", authored_at: timestamp, subject: "Prepare the change" },
    ],
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

beforeAll(async () => { await i18n.changeLanguage("en-US"); });
beforeEach(() => {
  vi.spyOn(repositoryAPI, "list").mockResolvedValue({ items: [web, api] });
  vi.spyOn(repositoryPreviewAPI, "refs").mockImplementation(async (_, slug) => refs(slug === api.slug ? api : web));
  vi.spyOn(repositoryPreviewAPI, "compareBranches").mockResolvedValue(comparison("Add search"));
  vi.spyOn(changesetAPI, "create").mockResolvedValue({
    changeset: { id: "cs-1", repository: web.slug, created_by: "dev", title: "Plan work",
      revisions: [], evaluations: [], evidence: [], reviews: [], audit: [] },
    status: "draft", version: 1, created_at: timestamp, updated_at: timestamp,
  });
});
afterEach(() => { vi.restoreAllMocks(); });

async function openPage(params: Record<string, string> = {}) {
  const user = userEvent.setup();
  const onNotify = vi.fn();
  render(<StrictMode><MemoryRouter initialEntries={[`/orgs/demo/changesets/new?${new URLSearchParams(params)}`]}>
    <Routes><Route path="/orgs/:org/changesets/new" element={<ChangesetCreatePage organization={organization} onNotify={onNotify} />} />
      <Route path="/orgs/demo/changesets/cs-1" element={<h1>Created detail</h1>} /></Routes>
  </MemoryRouter></StrictMode>);
  const row = (n: number) => within(screen.getByRole("group", { name: `Repository ${n}` }));
  const bannerButton = await screen.findByRole("button", { name: "New changeset" });
  return {
    user, row, onNotify, bannerButton,
    open: () => user.click(screen.getByRole("button", { name: "New changeset" })),
    get title() { return screen.getByRole("textbox", { name: "Add a title" }); },
    get submit() { return within(screen.getByRole("form", { name: "New changeset" })).getByRole("button", { name: "New changeset" }); },
    add: screen.getByRole("button", { name: "Add repository" }),
    async choose(n: number, label: RegExp, option: string | RegExp) {
      const picker = row(n).getByRole("button", { name: label });
      await waitFor(() => expect(picker).toBeEnabled());
      await user.click(picker);
      await user.click(screen.getByRole("option", { name: option }));
    },
  };
}

it("validates URL refs before comparing, and keeps tags and unknown branches out of the request", async () => {
  const pending = deferred<RepositoryPreviewRefs>();
  vi.mocked(repositoryPreviewAPI.refs).mockReturnValue(pending.promise);
  const page = await openPage({ repository: api.slug, branch: "v1" });
  const newButtons = () => screen.getAllByRole("button", { name: "New changeset" });
  expect(newButtons()).toEqual([page.bannerButton]);
  expect(page.bannerButton.closest("[role=status]")).toHaveClass("af-alert--info");
  expect(page.row(1).getByRole("button", { name: "Remove repository" })).toBeDisabled();
  expect(screen.queryByRole("form")).toBeNull();
  expect(page.row(1).getByRole("button", { name: /^Source branch/ })).toBeDisabled();
  await act(async () => pending.resolve(refs(api)));
  expect(page.row(1).getByRole("button", { name: /^Repository / })).toHaveAccessibleName(`Repository ${api.slug}`);
  expect(repositoryPreviewAPI.compareBranches).not.toHaveBeenCalled();
  await page.user.click(page.bannerButton);
  expect(page.title).toHaveFocus();
  expect(newButtons()).toEqual([page.submit]);
  const actions = within(screen.getByRole("form")).getByRole("group", { name: "" });
  const split = within(actions).getByRole("group", { name: "Choose creation mode" });
  expect(Array.from(actions.children)).toEqual([split]);
  expect(within(split).getAllByRole("button")).toEqual([page.submit, within(split).getByRole("button", { name: "Choose creation mode" })]);
  await page.user.type(page.title, "Plan work");
  expect(page.submit).toBeDisabled();
  await page.choose(1, /^Source branch/, feature);
  expect(page.title).toHaveValue("Plan work");
  expect(repositoryPreviewAPI.compareBranches).toHaveBeenCalledWith(organization.id, api.slug, api.default_branch, feature);
});

it("compares two targets independently, aggregates them and creates a draft pinned to both previews", async () => {
  const apiDiff = comparison("Older API change", api.slug);
  apiDiff.head_sha = "api-head";
  apiDiff.commits[0].authored_at = timestamp;
  apiDiff.commits_truncated = true;
  vi.mocked(repositoryPreviewAPI.compareBranches).mockImplementation(async (_, repo) => repo === api.slug ? apiDiff : comparison("Newer web change"));
  const page = await openPage({ repository: web.slug, branch: feature });
  await screen.findByText("Newer web change");
  expect(screen.queryByRole("form")).toBeNull();
  await page.user.click(page.add);
  expect(page.row(2).getByRole("button", { name: `Repository ${api.slug}` })).toHaveFocus();
  expect(page.add).toBeDisabled();
  expect(screen.queryByRole("form")).toBeNull();
  await page.user.keyboard("{Enter}");
  expect(screen.getByRole("option", { name: /demo\/web/ })).toHaveAttribute("aria-disabled", "true");
  await page.user.keyboard("{Escape}");
  await page.choose(2, /^Source branch/, feature);
  expect(screen.getByText("2 repositories · 4+ commits · 2 changed files")).toBeVisible();
  expect(page.row(2).getByRole("status")).toHaveTextContent("Able to create");
  expect(page.row(2).getByRole("status")).toHaveClass("af-label--success");
  expect(page.row(2).getByRole("button", { name: "Remove repository" })).toHaveClass("af-button--danger-ghost", "af-icon-button");
  const commitsTab = screen.getByRole("tab", { name: "Commits 4+", selected: true });
  const filesTab = screen.getByRole("tab", { name: "Files changed 2" });
  const group = (name: string) => within(screen.getByRole("region", { name }));
  expect(group(api.slug).getByText("Older API change")).toBeVisible();
  expect(group(web.slug).getByText("Newer web change")).toBeVisible();
  await page.user.click(group(web.slug).getByRole("button", { name: "Copy full SHA for head" }));
  expect(await navigator.clipboard.readText()).toBe("head");
  commitsTab.focus();
  await page.user.keyboard("{ArrowRight}");
  expect(filesTab).toHaveFocus();
  for (const repo of [web, api]) expect(group(repo.slug).getByRole("heading", { name: /notes.txt/ })).toBeVisible();
  await page.user.keyboard("{ArrowLeft}");
  expect(group(api.slug).queryByRole("heading", { name: /notes.txt/ })).toBeNull();
  await page.open();
  expect(page.title).toHaveValue("Newer web change");
  expect(screen.getByRole("complementary", { name: "Participating repositories" })).toHaveTextContent(api.slug);
  await page.user.type(screen.getByRole("textbox", { name: "Add a description" }), "Ship **search**");
  const mode = screen.getByRole("button", { name: "Choose creation mode" });
  await page.user.click(mode);
  expect(screen.getByRole("menuitemradio", { name: "New changeset" })).toBeChecked();
  await page.user.click(screen.getByRole("menuitemradio", { name: /^Create as draft/ }));
  expect(mode).toHaveFocus();
  expect(changesetAPI.create).not.toHaveBeenCalled();
  await page.choose(2, /^Base branch/, followup);
  expect(screen.getByRole("complementary", { name: "Participating repositories" })).toHaveTextContent(`${followup} ← ${feature}`);
  await page.user.click(screen.getByRole("button", { name: "Create as draft" }));
  expect(changesetAPI.create).toHaveBeenCalledWith(organization.id, { title: "Newer web change", description: "Ship **search**", draft: true,
    targets: [{ repository: web.slug, base_branch: "trunk", source_branch: feature, expected_head_sha: "head" },
      { repository: api.slug, base_branch: followup, source_branch: feature, expected_head_sha: "api-head" }] });
  expect(await screen.findByRole("heading", { name: "Created detail" })).toBeVisible();
  expect(page.onNotify).toHaveBeenLastCalledWith(i18n.t("changesets:create.successMessage"));
});

it("ignores stale and removed comparisons, retaining the current row and its focus", async () => {
  const stale = deferred<PullRequestComparison>();
  const removed = deferred<PullRequestComparison>();
  const compare = vi.mocked(repositoryPreviewAPI.compareBranches).mockReturnValueOnce(stale.promise)
    .mockResolvedValueOnce(comparison("Current")).mockReturnValueOnce(removed.promise);
  const page = await openPage({ branch: feature });
  await waitFor(() => expect(compare).toHaveBeenCalledOnce());
  await page.choose(1, /^Source branch/, followup);
  await act(async () => stale.resolve(comparison("Stale")));
  expect(screen.getByText("Current")).toBeVisible();
  await page.user.click(page.add);
  await page.choose(2, /^Source branch/, feature);
  expect(screen.queryByRole("form")).toBeNull();
  await page.user.click(page.row(2).getByRole("button", { name: "Remove repository" }));
  await act(async () => removed.resolve(comparison("Removed", api.slug)));
  expect(page.row(1).getByRole("button", { name: `Repository ${web.slug}` })).toHaveFocus();
  expect(page.row(1).getByRole("button", { name: "Remove repository" })).toBeDisabled();
  await page.open();
  expect(page.title).toHaveValue("Current");
  expect(page.submit).toBeEnabled();
  expect(compare).toHaveBeenCalledTimes(3);
});

it.each(["My title", ""])("preserves manual title %j across a delayed comparison", async expected => {
  const pending = deferred<PullRequestComparison>();
  vi.mocked(repositoryPreviewAPI.compareBranches).mockReturnValue(pending.promise);
  const page = await openPage({ branch: feature });
  await page.user.click(page.bannerButton);
  await page.user.type(page.title, "My title");
  if (!expected) await page.user.clear(page.title);
  await act(async () => pending.resolve(comparison("Suggested")));
  expect(page.title).toHaveValue(expected);
  if (!expected) expect(page.submit).toBeDisabled();
});

it("retries failed comparisons and permits an explicitly compared no-change target", async () => {
  const empty = { repository: web.slug, base_sha: "base", head_sha: "base", patch: "", commits: [], commits_truncated: false };
  vi.mocked(repositoryPreviewAPI.compareBranches).mockRejectedValueOnce(new Error()).mockResolvedValueOnce(empty);
  const page = await openPage({ branch: web.default_branch });
  await page.user.click(page.bannerButton);
  await page.user.type(page.title, "Plan work");
  expect(page.submit).toBeDisabled();
  await page.user.click(page.row(1).getByRole("button", { name: "Retry" }));
  expect(page.row(1).getByRole("status")).toHaveTextContent("No differences");
  expect(page.row(1).getByRole("status")).toHaveClass("af-label--attention");
  await page.user.click(page.submit);
  expect(changesetAPI.create).toHaveBeenCalledWith(organization.id, expect.objectContaining({ draft: false,
    targets: [{ repository: web.slug, base_branch: "trunk", source_branch: "trunk", expected_head_sha: "base" }] }));
});

it("retries failed refs without losing the prefilled source", async () => {
  const getRefs = vi.mocked(repositoryPreviewAPI.refs).mockRejectedValueOnce(new Error());
  const page = await openPage({ branch: feature });
  expect(await page.row(1).findByText("Branches could not be loaded.")).toHaveClass("af-label--danger");
  await page.user.click(page.bannerButton);
  expect(page.submit).toBeDisabled();
  await page.user.click(page.row(1).getByRole("button", { name: "Retry" }));
  await waitFor(() => expect(page.title).toHaveValue("Add search"));
  expect(getRefs).toHaveBeenCalledTimes(2);
});

it("refreshes a moved source and requires another explicit submit with the new pin", async () => {
  vi.mocked(changesetAPI.create).mockRejectedValueOnce(new APIError("Source branch moved", 409));
  const updated = deferred<PullRequestComparison>();
  vi.mocked(repositoryPreviewAPI.compareBranches).mockResolvedValueOnce(comparison("Old head")).mockReturnValueOnce(updated.promise);
  const page = await openPage({ branch: feature });
  await page.open();
  await waitFor(() => expect(page.title).toHaveValue("Old head"));
  await page.user.click(page.submit);
  expect(page.submit).toBeDisabled();
  await act(async () => updated.resolve({ ...comparison("New head"), head_sha: "new-head" }));
  expect(page.title).toHaveValue("New head");
  expect(changesetAPI.create).toHaveBeenCalledTimes(1);
  await page.user.click(page.submit);
  expect(changesetAPI.create).toHaveBeenLastCalledWith(organization.id, expect.objectContaining({
    targets: [expect.objectContaining({ expected_head_sha: "new-head" })],
  }));
});
