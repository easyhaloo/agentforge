import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { CommitDetailHeader } from "./CommitDetailHeader";
import { CommitMessageCard } from "./CommitMessageCard";
import { DiffExplorer } from "./DiffExplorer";
import { FileDiffCard } from "./FileDiffCard";
import i18n from "../../../locales";
import { CommitAuthorByline } from "./CommitAuthorByline";
import { ChangesetHovercard, CommitMetaHovercard } from "./CommitMetaHovercard";
import { DiffFileTree } from "./DiffFileTree";

beforeAll(async () => {
  await i18n.changeLanguage("en-US");
});

describe("shared commit and diff components", () => {
  it("groups paths, reports the selected file, and preserves modified link clicks", () => {
    const select = vi.fn();
    render(<DiffFileTree ariaLabel="Changed files" selectedPath="src/lib/main.ts" onSelect={select}
      files={[{ path: "src/lib/main.ts", id: "patch-main", status: "added" }]}/>);
    const tree = within(screen.getByRole("navigation", { name: "Changed files" }));
    expect(tree.getByText("src/lib").closest("details")).toHaveAttribute("open");
    const file = tree.getByRole("link", { name: /main.ts/ });
    expect(file).toHaveAttribute("href", "#patch-main");
    expect(file).toHaveAttribute("aria-current", "location");
    fireEvent.click(file, { ctrlKey: true });
    expect(select).not.toHaveBeenCalled();
    fireEvent.click(file);
    expect(select).toHaveBeenCalledWith("src/lib/main.ts");
  });

  it("shows the commit actions, collapsed authors, checks and signature", () => {
    const copy = vi.fn();
    render(<MemoryRouter><CommitDetailHeader sha="1234567890" browseTo="/browse" onCopyPermalink={copy}
      author={{ authors: ["Alex", "Jo", "Sam"].map(name => ({ name })), authoredAt: "2026-01-01", authoredLabel: "authored yesterday" }}
      checks={{ passed: 5, total: 6 }} verified/></MemoryRouter>);
    expect(screen.getByRole("heading", { name: "Commit 1234567" })).toBeVisible();
    expect(screen.getByText("Browse files")).toHaveAttribute("href", "/browse");
    expect(screen.getByText("5/6")).toBeVisible();
    expect(screen.getByText("Verified")).toBeVisible();
    expect(screen.queryByText("Sam")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "3 people" }));
    expect(within(screen.getByRole("region", { name: "Commit authors" })).getByText("Sam")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /copy permalink/i }));
    expect(copy).toHaveBeenCalledOnce();
  });

  it("links subject references, follows the subject with the body, and copies the full SHA", () => {
    const copy = vi.fn();
    render(<MemoryRouter><CommitMessageCard sha="abcdef01234" subject="Fix #12" body={"First line\nSecond line"}
      branch="main" references={[{ number: 12, kind: "issue", to: "/issues/12" }]}
      parents={[{ sha: "0123456789", to: "/parent" }]} stats={{ count: 2, additions: 3, deletions: 1 }} onCopySHA={copy}/></MemoryRouter>);
    const subject = screen.getByRole("heading", { name: "Fix #12" });
    expect(within(subject).getByRole("link", { name: "#12" })).toHaveAttribute("href", "/issues/12");
    expect(subject.nextElementSibling?.tagName).toBe("PRE");
    expect(subject.nextElementSibling?.textContent).toBe("First line\nSecond line");
    expect(screen.getByText("1 parent")).toBeVisible();
    expect(screen.getByText("2 files changed")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /copy.*abcdef0/i }));
    expect(copy).toHaveBeenCalledWith("abcdef01234");
  });

  it("filters a diff by matching code and forwards file selection", () => {
    const select = vi.fn();
    render(<DiffExplorer files={[{ path: "docs/a.md", status: "modified" }, { path: "src/b.ts", status: "added" }]}
      countMatches={(file, query) => file.path.startsWith("docs/") && query === "needle" ? 2 : 0}
      renderFile={file => <code key={file.path}>{file.path}</code>} onSelectFile={select}/>);
    fireEvent.change(screen.getByRole("textbox", { name: "Search within code" }), { target: { value: " Needle " } });
    expect(screen.getByRole("status")).toHaveTextContent("2 matching lines");
    expect(screen.queryByText("src/b.ts")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: /a.md/ }));
    expect(select).toHaveBeenCalledWith("docs/a.md");
  });

  it("exposes diff controls and hides the collapsed patch", () => {
    const toggle = vi.fn(), copy = vi.fn(), expand = vi.fn();
    render(<FileDiffCard path="src/main.ts" collapsed onToggle={toggle} onCopyPath={copy}
      modeChange="100644 → 100755" additions={2} deletions={1} expand={{ onClick: expand }} actions={[]}>
      <code>example patch</code>
    </FileDiffCard>);
    expect(screen.getByText("example patch")).not.toBeVisible();
    expect(screen.getByText("100644 → 100755")).toBeVisible();
    const button = screen.getByRole("button", { name: "Expand src/main.ts" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(button);
    fireEvent.click(screen.getByRole("button", { name: "Copy path for src/main.ts" }));
    fireEvent.click(screen.getByRole("button", { name: "Expand all lines: src/main.ts" }));
    expect(toggle).toHaveBeenCalledOnce();
    expect(copy).toHaveBeenCalledOnce();
    expect(expand).toHaveBeenCalledOnce();
  });

  it("formats co-authors and exposes a profile action by keyboard", () => {
    const follow = vi.fn();
    render(<CommitAuthorByline authors={[
      { name: "Alex", profile: { name: "Alex Morgan", action: { label: "Follow", pressed: false, onClick: follow } } },
      { name: "Jo" },
    ]} authoredAt="2026-01-01" authoredLabel="committed yesterday"/>);
    expect(screen.getByText("committed yesterday")).toHaveAttribute("datetime", "2026-01-01");
    expect(screen.getByText("Jo").parentElement).toHaveTextContent("Alex and Jo");
    const author = screen.getByRole("button", { name: "Alex" });
    act(() => author.focus());
    const action = screen.getByRole("button", { name: "Follow" });
    expect(action).toHaveAttribute("aria-pressed", "false");
    act(() => action.focus());
    fireEvent.click(action);
    expect(follow).toHaveBeenCalledOnce();
    fireEvent.keyDown(action, { key: "Escape" });
    expect(screen.queryByRole("button", { name: "Follow" })).not.toBeInTheDocument();
    expect(author).toHaveFocus();
  });

  it.each([CommitMetaHovercard, ChangesetHovercard])("renders an accessible summary from a reference", Hovercard => {
    render(<Hovercard ariaLabel="Summary" trigger={<a href="#reference">Open reference</a>} title="Build pipeline" reference="#12"/>);
    const link = screen.getByRole("link");
    fireEvent.focus(link);
    expect(within(screen.getByRole("region", { name: "Summary" })).getByText("#12")).toBeVisible();
    fireEvent.keyDown(link, { key: "Escape" });
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
  });
});
