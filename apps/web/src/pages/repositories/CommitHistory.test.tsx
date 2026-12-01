import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { RepositoryCommit } from "../../shared/api/identity";
import { formatCalendarDay, formatISOCalendarDay } from "../../shared/i18n/format";
import { repositoryPreviewAPI } from "../../shared/api/identity";
import { CommitHistory } from "./CommitHistory";

vi.mock("react-i18next", async (importOriginal) => {
  const t = (key: string, options?: { date?: string; sha?: string; name?: string }) =>
    [key, options?.date ?? options?.sha ?? options?.name].filter(Boolean).join(" ");
  return { ...await importOriginal<typeof import("react-i18next")>(), useTranslation: () => ({ t, i18n: { language: "en-US" } }) };
});

const commits: RepositoryCommit[] = [
  { sha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", parents: [], author: "Alice", authored_at: "2026-11-29T10:00:00Z", subject: "First commit", verified: true },
  { sha: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", parents: ["aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"], author: "Bob", authored_at: "2026-11-29T10:00:00Z", subject: "Second commit" },
  { sha: "cccccccccccccccccccccccccccccccccccccccc", parents: ["bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"], author: "Alice", authored_at: "2026-11-28T10:00:00Z", subject: "Third commit", verified: false },
];

function setup({ author = "", day = "" } = {}) {
  const onFilter = vi.fn();
  const onCopy = vi.fn();
  const onCopySHA = vi.fn();
  render(<MemoryRouter><CommitHistory
    organizationID="org-1" handle="test-org" repository="owner/repo" refName="refs/heads/main"
    makeQuery={(params: Record<string, string>) => `?${new URLSearchParams(params)}`}
    referencePicker={<div data-testid="ref-picker"/>} author={author} day={day}
    onFilter={onFilter} onCopy={onCopy} onCopySHA={onCopySHA}/></MemoryRouter>);
  return { onFilter, onCopy, onCopySHA };
}

vi.mock("../../shared/api/identity", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../shared/api/identity")>(),
  repositoryPreviewAPI: { history: vi.fn(() => Promise.resolve({ repository: "owner/repo", commit_sha: commits[0].sha, items: commits })) },
}));

describe("CommitHistory", () => {
  it("groups commits by date with avatars, authoredOn text, SHA, and verified badges", async () => {
    setup();
    await screen.findByText("First commit");
    expect(screen.getAllByRole("heading", { name: /^repositories:browser.commitsOn/ })).toHaveLength(2);
    for (const commit of commits) {
      const row = screen.getByRole("link", { name: commit.subject }).closest("li")!;
      expect(row.querySelector("svg[viewBox='0 0 7 7']")).toBeInTheDocument();
      expect(within(row).getByRole("button", { name: commit.author })).toBeInTheDocument();
      expect(within(row).getByText(/^repositories:browser.authoredOn/)).toHaveAttribute("datetime", commit.authored_at);
      expect(within(row).getByRole("link", { name: commit.sha.slice(0, 7) })).toHaveAccessibleDescription("repositories:browser.viewCommitDetails");
    }
    const verifiedRow = screen.getByRole("link", { name: "First commit" }).closest("li")!;
    expect(screen.getByText("repositories:browser.verified")).toBe(within(verifiedRow).getByText("repositories:browser.verified"));
  });

  it("maps picker changes to URL filter values while keeping the other filter", async () => {
    const day = formatISOCalendarDay(commits[0].authored_at);
    const previousDay = formatISOCalendarDay(commits[2].authored_at);
    const { onFilter } = setup({ author: "Alice", day });
    await screen.findByText("First commit");
    fireEvent.click(screen.getByRole("button", { name: "repositories:browser.filterAuthor" }));
    const authors = within(screen.getByRole("dialog"));
    fireEvent.change(authors.getByPlaceholderText("repositories:history.findAuthor"), { target: { value: "bo" } });
    fireEvent.click(authors.getByRole("button", { name: "Bob" }));
    expect(onFilter).toHaveBeenLastCalledWith("Bob", day);

    const calendarTrigger = screen.getByRole("button", { name: "repositories:browser.filterDate" });
    fireEvent.click(calendarTrigger);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: previousDay }));
    expect(onFilter).toHaveBeenLastCalledWith("Alice", previousDay);
    fireEvent.click(calendarTrigger);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "repositories:history.clearDate" }));
    expect(onFilter).toHaveBeenLastCalledWith("Alice", "");
  });

  it("reads legacy day links and sends an ISO day on the next filter change", async () => {
    const { authored_at: authoredAt } = commits[2];
    const { onFilter } = setup({ day: formatCalendarDay(authoredAt) });
    await screen.findByText("Third commit");
    expect(screen.queryByText("First commit")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Alice" }));
    expect(onFilter).toHaveBeenLastCalledWith("Alice", formatISOCalendarDay(authoredAt));
  });

  it("uses decorative Octicons for copying the SHA and browsing at a commit", async () => {
    const { onCopy, onCopySHA } = setup();
    const subject = await screen.findByRole("link", { name: "First commit" });
    const row = within(subject.closest("li")!);
    const copy = row.getByRole("button", { name: "repositories:browser.copySHA aaaaaaa" });
    const browse = row.getByRole("link", { name: "repositories:browser.browseAtCommit" });
    for (const action of [copy, browse]) {
      const icon = action.querySelector("svg");
      expect(icon).toHaveAttribute("fill", "currentColor");
      expect(icon).toHaveAttribute("viewBox", "0 0 16 16");
      expect(icon).toHaveAttribute("aria-hidden", "true");
    }
    fireEvent.click(copy);
    expect(onCopySHA).toHaveBeenCalledWith(commits[0].sha);
    expect(browse).toHaveAttribute("href", `/?commit=${commits[0].sha}`);
    expect(onCopy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "repositories:preview.copyPermalink" }));
    expect(onCopy).toHaveBeenCalledWith(commits[0].sha);
  });

  it("maps commit message, co-authors, checks and verification details from the history response", async () => {
    const sha = commits[1].sha;
    vi.mocked(repositoryPreviewAPI.history).mockResolvedValueOnce({ repository: "owner/repo", commit_sha: commits[0].sha, items: [{
      ...commits[1],
      body: "Preserve the selected author while browsing.",
      co_authors: ["Carol", "Carol", "Bob"],
      author_profiles: { Bob: {
        name: "Bob Example", handle: "@bob", avatar_url: "/bob.png", status: { emoji: "🎯", text: "Focusing" },
        bio: "Maintains build tooling", location: "Hangzhou",
        memberships: [{ kind: "org", label: "Platform", href: "/orgs/platform" }, { kind: "team", label: "Build" }],
      } },
      checks: { status: "failed", passed: 0, failed: 1, pending: 0, total: 1, runs: [{
        run_id: "check-1", pipeline_id: "build", name: "Build", status: "failed", event: "push", created_at: commits[1].authored_at,
      }] },
      verification: { verified: true, reason: "valid", key_id: "ABC123", verified_at: commits[1].authored_at },
    }] });
    const { onFilter } = setup();
    const bob = await screen.findByRole("button", { name: "Bob" });
    const carol = screen.getByRole("button", { name: "Carol" });
    expect(bob.closest(".af-commit-card__byline")).toHaveTextContent("Bob and Carol");
    fireEvent.mouseEnter(bob);
    const bobProfile = within(await screen.findByRole("region", { name: "repositories:browser.profileCardAria Bob" }));
    for (const text of ["Bob Example", "@bob", "Focusing", "Maintains build tooling", "Hangzhou", "repositories:browser.committedToRepo", "repositories:browser.memberOf Build"]) {
      expect(bobProfile.getByText(text)).toBeVisible();
    }
    expect(bobProfile.getByRole("link", { name: "repositories:browser.memberOf Platform" })).toHaveAttribute("href", "/orgs/platform");
    fireEvent.click(bob);
    expect(onFilter).toHaveBeenLastCalledWith("Bob", "");
    fireEvent.keyDown(document.body, { key: "Escape" });
    fireEvent.mouseEnter(carol);
    const carolProfile = within(await screen.findByRole("region", { name: "repositories:browser.profileCardAria Carol" }));
    expect(carolProfile.getByText("Carol")).toBeVisible();
    expect(carolProfile.getByText("repositories:browser.committedToRepo")).toBeVisible();
    fireEvent.click(carol);
    expect(onFilter).toHaveBeenLastCalledWith("Carol", "");
    fireEvent.keyDown(document.body, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "repositories:browser.showDescription bbbbbbb" }));
    expect(screen.getByText("Preserve the selected author while browsing.")).toBeVisible();
    const checks = screen.getByRole("button", { name: "common:commitBar.checks · common:commitBar.status.failed" });
    fireEvent.click(checks);
    const details = within(screen.getByRole("dialog")).getByRole("link", { name: "common:commitBar.detailsFor Build" });
    expect(details).toHaveAttribute("href", "/orgs/test-org/pipeline-runs/check-1?fromRepository=owner%2Frepo");
    fireEvent.keyDown(details, { key: "Escape" });
    expect(checks).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "repositories:browser.verified" }));
    expect(within(screen.getByRole("dialog")).getByText("ABC123")).toBeVisible();
    expect(screen.getByRole("link", { name: "repositories:history.compareToCurrent" })).toHaveAttribute(
      "href", `/?change=${commits[0].sha}&base=${sha}&author=&day=`,
    );
  });

  it("shows the base profile on a single-author commit without API profile fields", async () => {
    setup();
    const subject = await screen.findByRole("link", { name: "First commit" });
    const row = within(subject.closest("li")!);
    fireEvent.mouseEnter(row.getByRole("button", { name: "Alice" }));
    const profile = await row.findByRole("region", { name: "repositories:browser.profileCardAria Alice" });
    expect(within(profile).getByText("repositories:browser.committedToRepo")).toBeVisible();
  });

  it("waits for the history request before rendering filters", async () => {
    setup();
    expect(screen.getByRole("status")).toHaveTextContent("repositories:browser.historyLoading");
    expect(screen.getByTestId("ref-picker")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "repositories:browser.filterAuthor" })).not.toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "repositories:browser.filterAuthor" })).toBeInTheDocument();
  });
});
