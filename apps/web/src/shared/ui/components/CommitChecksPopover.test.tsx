import "@testing-library/jest-dom/vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { CommitChecksSummary } from "../../api/identity";
import { ChecksBadge, CommitChecksPopover } from "./CommitChecksPopover";

const createdAt = "2026-11-29T10:00:00Z";
const summary: CommitChecksSummary = {
  status: "failed", passed: 1, failed: 1, pending: 1, total: 3,
  runs: [
    { run_id: "build-1", pipeline_id: "build", name: "Build", status: "succeeded", event: "push", created_at: createdAt, completed_at: "2026-11-29T10:01:12Z" },
    { run_id: "test-1", pipeline_id: "test", name: "Test", status: "timed_out", event: "push", created_at: createdAt },
    { run_id: "lint-1", pipeline_id: "lint", name: "Lint", status: "running", event: "push", created_at: createdAt },
  ],
};

describe("Commit checks", () => {
  it("uses the run outcome and duration and returns focus on Escape", async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><CommitChecksPopover summary={summary} runHref={run => `/runs/${run.run_id}`} /></MemoryRouter>);
    const trigger = screen.getByRole("button", { name: "Checks · Failed" });
    expect(trigger).toHaveAttribute("aria-haspopup", "dialog");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    await user.tab();
    expect(trigger).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    const dialog = screen.getByRole("dialog", { name: "Checks" });
    const build = within(dialog).getByRole("link", { name: "Details for Build" });
    expect(build).toHaveFocus();
    expect(build).toHaveAttribute("href", "/runs/build-1");
    for (const label of ["Passed", "Timed out", "Running", "1m 12s"]) expect(within(dialog).getByText(label)).toBeVisible();
    await user.keyboard("{Escape}");
    expect(dialog).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveFocus();
  });

  it("renders summaries without runs as a static badge and omits empty checks", () => {
    const { rerender } = render(<CommitChecksPopover summary={{ ...summary, runs: undefined }} />);
    expect(screen.getByRole("img", { name: "Checks · Failed · 1 of 3 checks passed" })).toHaveTextContent("1 / 3");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    rerender(<ChecksBadge summary={{ status: "pending", passed: 0, total: 0 }} />);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});
