import "@testing-library/jest-dom/vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import i18n from "../../locales";
import { APIError, changesetAPI, organizationAPI, repositoryPreviewAPI, type ChangesetTarget, type OrganizationSummary, type StoredChangeset } from "../../shared/api/identity";
import type { ChangesetTab } from "../../shared/routing";
import { ChangesetDetailPage } from "./ChangesetDetailPage";

const org: OrganizationSummary = { id: "org", slug: "demo", name: "Demo", role: "member" };
const targets = [
  { repository: "app/web", base_branch: "main", source_branch: "topic" },
  { repository: "app/api", base_branch: "stable", source_branch: "backend" },
];
const at = "2026-01-01T00:00:00Z";
const pins = targets.map((target, i) => ({ repository: target.repository, ref: target.source_branch,
  base_sha: String(i + 1).repeat(40), commit_sha: String(i + 3).repeat(40) }));
const revision = { id: "rev2", ref: "topic", commit_sha: pins[0].commit_sha, targets: [...pins].reverse(), created_at: at };
function record(): StoredChangeset {
  return { changeset: { id: "cs", title: "Coordinated release", description: "Release **together**.", created_by: "author",
    repository: targets[0].repository, targets, revisions: [{ ...revision, id: "rev1", targets: pins.map(pin => ({ ...pin, commit_sha: 'a'.repeat(40) })) }, revision],
    evaluations: [], reviews: [], evidence: [], audit: [] }, status: "ready_to_merge", version: 2, created_at: at, updated_at: at };
}
function open(tab: ChangesetTab, item = record(), organization = org, actor = "author") {
  vi.spyOn(changesetAPI, "get").mockResolvedValue(item);
  render(<MemoryRouter><ChangesetDetailPage changesetID="cs" organization={organization} accountUserID={actor} tab={tab} onNotify={vi.fn()}/></MemoryRouter>);
  return userEvent.setup();
}
const button = (name: string) => screen.getByRole("button", { name });
const repoRow = (repository: string) => within(document.querySelector<HTMLElement>(`[data-repository="${repository}"]`)!);
function clean(target: ChangesetTarget) {
  const pin = pins.find(p => p.repository === target.repository)!;
  return { status: 'clean' as const, target: { ref: target.base_branch, sha: pin.base_sha }, sources: [{ ref: pin.ref, sha: pin.commit_sha }] };
}
function receipts(item: StoredChangeset) {
  return { ...item, status: "merged" as const, changeset: { ...item.changeset, merge: { id: "merge", actor: "author", created_at: at, revision_id: revision.id,
    target_ref: "main", commit_sha: "primary-merge", targets: [...targets].reverse().map(t => ({ repository: t.repository, target_ref: t.base_branch, merge_commit_sha: `merged-${t.base_branch}` })) } } };
}
beforeAll(() => i18n.changeLanguage("en-US"));
afterEach(() => vi.restoreAllMocks());

it("joins the matrix by repository and links the pinned primary commit read-only", async () => {
  open("overview", receipts(record()));
  await screen.findByRole("region", { name: "Target repositories" });
  expect(await screen.findByText("together")).toHaveProperty("tagName", "STRONG");
  for (const [i, target] of targets.entries()) {
    const row = within(screen.getByRole("row", { name: new RegExp(target.repository) }));
    expect(row.getByTitle(pins[i].commit_sha)).toBeVisible();
    expect(row.getByText("Merged")).toBeVisible();
  }
  expect(screen.getByRole("link", { name: "View files in WebIDE" })).toHaveAttribute("href", `/orgs/demo/webide?repository=app%2Fweb&commit=${pins[0].commit_sha}`);
  expect(screen.getByRole("link", { name: "View revisions" })).toHaveAttribute("href", "/orgs/demo/changesets/cs/revisions");
});

it("preserves the legacy changeset edit link", async () => {
  const item = record(); delete item.changeset.targets;
  open("overview", item);
  expect(await screen.findByRole("link", { name: "View files in WebIDE" })).toHaveAttribute("href", `/orgs/demo/webide?repository=app%2Fweb&commit=${pins[0].commit_sha}&changeset=cs`);
  expect(screen.queryByRole("region", { name: "Target repositories" })).toBeNull();
});

it("refreshes one or all source branches and displays the returned joint snapshot alongside history", async () => {
  const item = record();
  const next = { ...revision, id: "rev3", targets: [pins[0], { ...pins[1], commit_sha: "new-api-head" }] };
  const add = vi.spyOn(changesetAPI, "addRevision").mockResolvedValue({ ...item, changeset: { ...item.changeset, revisions: [...item.changeset.revisions, next] } });
  const refs = vi.spyOn(repositoryPreviewAPI, "refs");
  const user = open("revisions", item);
  await user.click(await screen.findByRole("button", { name: "Refresh app/api" }));
  expect(add).toHaveBeenCalledWith("org", "cs", [{ repository: "app/api", ref: "backend" }]);
  expect(await screen.findByText("new-api-head")).toBeVisible();
  expect(document.querySelector('[data-revision="rev1"]')).toHaveTextContent('a'.repeat(40));
  await user.click(button("Refresh all repositories"));
  expect(add).toHaveBeenLastCalledWith("org", "cs", targets.map(t => ({ repository: t.repository, ref: t.source_branch })));
  expect(refs).not.toHaveBeenCalled();
});

const comparisons = targets.map((target, i) => ({ ...target, base_sha: pins[i].base_sha, head_sha: pins[i].commit_sha,
  commits: [], commits_truncated: false, patch: i ? "" : "diff --git a/readme b/readme\n--- a/readme\n+++ b/readme\n@@ -1 +1 @@\n-old\n+new\n" }));
it("rejects a moved comparison and retries into independently collapsible repository diffs", async () => {
  const compare = vi.spyOn(changesetAPI, "getComparison").mockResolvedValueOnce({ targets: [comparisons[0], { ...comparisons[1], head_sha: "moved" }] })
    .mockResolvedValue({ targets: [...comparisons].reverse() });
  const user = open("files");
  await screen.findByRole("alert");
  await user.click(button("Retry"));
  await screen.findByText("app/web", { selector: 'summary strong' });
  const [web, api] = document.querySelectorAll<HTMLDetailsElement>("details[data-repository]");
  expect(web).toHaveTextContent("readme"); expect(api).not.toHaveTextContent("readme");
  await user.click(web.querySelector("summary")!);
  expect(web.open).toBe(false); expect(api.open).toBe(true);
  expect(compare).toHaveBeenCalledTimes(2);
});

it.each(["conflict", "non_fast_forward", "moved", "unavailable"] as const)("blocks the coordinated merge for a %s target and names its repository", async status => {
  vi.spyOn(changesetAPI, "previewTarget").mockImplementation(async (_, target) => {
    const result = clean(target);
    if (target.repository === targets[0].repository) return result;
    if (status === "unavailable") throw new Error();
    if (status === "moved") return { ...result, sources: [{ ref: "backend", sha: "different" }] };
    return { ...result, status, conflictPaths: status === "conflict" ? ["src/handler.go"] : [] };
  });
  open("merge");
  const label = { conflict: "Merge conflict", non_fast_forward: "Fast-forward required", moved: "Branch moved. Refresh the revision.", unavailable: "Preview unavailable" }[status];
  await waitFor(() => expect(repoRow("app/api").getByRole("status")).toHaveTextContent(label));
  if (status === "conflict") expect(repoRow("app/api").getByText("src/handler.go")).toBeVisible();
  expect(repoRow("app/web").getByRole("status")).toHaveTextContent("No conflicts");
  expect(button("Merge changeset")).toBeDisabled();
});

it("retains the server's failing repository through recheck and shows actual per-target receipts after merge", async () => {
  const preview = vi.spyOn(changesetAPI, "previewTarget").mockImplementation(async (_, target) => clean(target));
  const merge = vi.spyOn(changesetAPI, "merge").mockRejectedValueOnce(new APIError("conflict", 409, "preflight app/api: git write conflict", "Git merge rejected"))
    .mockResolvedValue(receipts(record()));
  const user = open("merge");
  await waitFor(() => expect(button("Merge changeset")).toBeEnabled());
  await user.click(button("Merge changeset"));
  await waitFor(() => expect(preview).toHaveBeenCalledTimes(4));
  expect(screen.getByRole("alert")).toHaveTextContent("app/api");
  await user.click(button("Merge changeset"));
  expect(merge).toHaveBeenLastCalledWith("org", "cs");
  expect(await screen.findByText("Merge outcomes")).toBeVisible();
  expect(repoRow("app/api").getByText("Merged as merged-stable into stable")).toBeVisible();
  expect(repoRow("app/web").getByText("Merged as merged-main into main")).toBeVisible();
});

it("ignores a late preview of the old revision when marking a draft ready returns a new revision", async () => {
  const finish: Array<(data: ReturnType<typeof clean>) => void> = [];
  const preview = vi.spyOn(changesetAPI, "previewTarget").mockImplementation(() => new Promise(resolve => finish.push(resolve)));
  const item = record(); item.changeset.draft = true;
  const updated = record(); updated.changeset.revisions.push({ ...revision, id: "rev3" });
  const ready = vi.spyOn(changesetAPI, "updateState").mockResolvedValue(updated);
  const user = open("merge", item);
  await waitFor(() => expect(preview).toHaveBeenCalledTimes(1));
  await user.click(button("Mark ready for review"));
  expect(ready).toHaveBeenCalledWith("org", "cs", "ready");
  expect(preview.mock.calls[0][2].aborted).toBe(true);
  await act(async () => finish[0](clean(targets[0])));
  expect(button("Merge changeset")).toBeDisabled();
  await act(async () => finish[1](clean(targets[0])));
  expect(button("Merge changeset")).toBeDisabled();
  await act(async () => finish[2](clean(targets[1])));
  expect(button("Merge changeset")).toBeEnabled();
});

it.each([{ role: "viewer" }, { status: "suspended" }, { status: "pending_deletion" }] as const)("prevents preview and write actions for %o", async restriction => {
  const preview = vi.spyOn(changesetAPI, "previewTarget");
  const item = record(); item.changeset.draft = true;
  open("merge", item, { ...org, ...restriction });
  expect(await screen.findByRole("button", { name: "Merge changeset" })).toBeDisabled();
  expect(screen.queryByRole("button", { name: "Mark ready for review" })).toBeNull();
  expect(preview).not.toHaveBeenCalled();
});

it("blocks review assignment and decisions on a draft even for its assigned reviewer", async () => {
  const item = record(); item.changeset.draft = true; item.status = "in_review";
  item.changeset.reviews = [{ id: "r", revision_id: revision.id, reviewer: "reviewer", status: "pending", comment: "", created_at: at }];
  vi.spyOn(organizationAPI, "members").mockResolvedValue({ items: [], limit: 100, offset: 0 });
  open("review", item, org, "reviewer");
  expect(await screen.findByRole("button", { name: "Assign review" })).toBeDisabled();
  expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Mark ready for review" })).toBeNull();
});
