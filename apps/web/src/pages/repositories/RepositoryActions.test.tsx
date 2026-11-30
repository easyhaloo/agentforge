import "@testing-library/jest-dom/vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { repositoryAPI, type RepositoryAction } from "../../shared/api/identity";
import { RepositoryActions } from "./RepositoryActions";

vi.mock("../../shared/api/identity", async importOriginal => {
  const original = await importOriginal<typeof import("../../shared/api/identity")>();
  return { ...original, repositoryAPI: { ...original.repositoryAPI, actions: vi.fn(), workflows: vi.fn() } };
});

describe("RepositoryActions", () => {
  it("links a run to its commit, pull request and branch", async () => {
    const run: RepositoryAction = {
      id: "run-abc123", pipeline_id: "ci", pipeline: "CI", status: "failed", version: 2,
      event: "changeset_revision", created_at: "2026-11-29T10:00:00Z", actor: "Alex", actor_id: "alex-1",
      sha: "abc0123456789", branch: "feat/branch", changeset_id: "change-123", pull_number: 42, commit_subject: "Update code",
    };
    vi.mocked(repositoryAPI.workflows).mockResolvedValue({ items: [] });
    vi.mocked(repositoryAPI.actions).mockResolvedValue({ items: [run], has_more: false });
    render(<MemoryRouter initialEntries={["/orgs/team/repositories/team/repo/actions?event=changeset_revision"]}>
      <RepositoryActions organization={{ id: "org-1", slug: "team", name: "Team", role: "viewer" }} repository="team/repo" />
    </MemoryRouter>);
    const title = await screen.findByRole("link", { name: "Update code" });
    const row = within(title.closest("li")!);
    expect(title).toHaveAttribute("href", "/orgs/team/pipeline-runs/run-abc123?fromRepository=team%2Frepo&event=changeset_revision");
    expect(row.getByText("CI")).toBeVisible();
    expect(row.getByRole("link", { name: "PR #42" })).toHaveAttribute("href", "/orgs/team/repositories/team/repo/pulls/change-123");
    expect(row.getByRole("link", { name: "abc0123" })).toHaveAttribute("href", "/orgs/team/repositories/team/repo?change=abc0123456789");
    expect(row.getByRole("link", { name: "feat/branch" })).toHaveAttribute("href", "/orgs/team/repositories/team/repo?ref=refs%2Fheads%2Ffeat%2Fbranch");
  });
});
