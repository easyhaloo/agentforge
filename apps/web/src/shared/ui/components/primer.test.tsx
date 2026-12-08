import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { Modal, Tabs } from "./index";
import {
  ActionList,
  ActionListGroup,
  ActionListItem,
  ActionMenu,
  CopyField,
  SegmentedControl,
  BorderBox,
  BorderBoxHeader,
  BorderBoxRow,
  BranchChip,
  ButtonGroup,
  CounterLabel,
  DiffStat,
  FileStatusBadge,
  FilterBar,
  Label,
  LatestCommitBar,
  StateLabel,
  Subhead,
  UnderlineNav,
  computeDiffStatBlocks,
} from "./primer";

describe("GitHub Primer shared primitives", () => {
  it("uses Primer underlines while retaining tab selection, panel linkage and keyboard focus", async () => {
    const user = userEvent.setup();
    function Example() {
      const [value, setValue] = useState("a");
      return <Tabs id="preview" variant="underline" ariaLabel="Preview" value={value} onChange={setValue}
        items={[{ key: "a", label: "First" }, { key: "b", label: "Unavailable", disabled: true }, { key: "c", label: "Last" }]} />;
    }
    render(<Example />);
    expect(screen.getByRole("tablist")).toHaveClass("af-underline-nav");
    await user.tab();
    await user.keyboard("{ArrowRight}");
    const last = screen.getByRole("tab", { name: "Last", selected: true });
    expect(last).toHaveFocus();
    expect(last).toHaveClass("af-underline-nav__item", "is-active");
    expect(last).toHaveAttribute("aria-controls", "preview-panel");
    expect(screen.getByRole("tab", { name: "First" })).not.toHaveClass("is-active");
  });

  it("previews commit metadata on focus and expands the full multiline message on demand", async () => {
    const user = userEvent.setup();
    const body = "Describe the change.\n\nInclude follow-up notes.";
    render(<MemoryRouter><LatestCommitBar sha="abcdef012345" commitTo="/commit/abcdef012345"
      historyTo="/history" commitCount={693} commit={{
        author: "Alex", subject: "Align navigation", authoredAt: "2026-11-20T12:00:00Z", body,
        pullRequest: { number: 184, to: "/pull/184" }, diffStat: { additions: 28, deletions: 6 },
      }}/></MemoryRouter>);
    const subject = screen.getByRole("link", { name: "Align navigation" });
    await user.tab();
    expect(subject).toHaveFocus();
    const preview = screen.getByRole("group", { name: "Commit preview" });
    expect(preview).toHaveTextContent("Alex");
    expect(within(preview).getByLabelText("+28 -6")).toBeVisible();
    await user.tab();
    const pull = within(preview).getByRole("link", { name: "Pull request #184" });
    expect(pull).toHaveFocus();
    expect(pull).toHaveAttribute("href", "/pull/184");
    await user.keyboard("{Escape}");
    expect(preview).not.toBeInTheDocument();
    expect(subject).toHaveFocus();

    const toggle = screen.getByRole("button", { name: "Show commit message" });
    const message = document.getElementById(toggle.getAttribute("aria-controls")!);
    expect(message).not.toBeVisible();
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(message).toBeVisible();
    expect(message?.textContent).toBe(body);
    await user.click(toggle);
    expect(message).not.toBeVisible();
    expect(screen.getByRole("link", { name: "abcdef0" })).toHaveAttribute("title", "abcdef012345");
    expect(screen.getByRole("link", { name: "693 Commits" })).toHaveAttribute("href", "/history");
  });

  it("leaves the hovered commit preview open when Escape dismisses a focused modal", async () => {
    const user = userEvent.setup();
    function Example() {
      const [open, setOpen] = useState(false);
      return <MemoryRouter>
        <button onClick={() => setOpen(true)}>Open modal</button>
        <LatestCommitBar sha="abcdef012345" commitTo="/commit" historyTo="/history"
          commit={{ author: "Alex", subject: "Align navigation", authoredAt: "2026-11-20T12:00:00Z" }}/>
        <Modal open={open} title="Example modal" onCancel={() => setOpen(false)}>Modal content</Modal>
      </MemoryRouter>;
    }
    render(<Example/>);
    await user.hover(screen.getByRole("link", { name: "Align navigation" }));
    const preview = screen.getByRole("group", { name: "Commit preview" });
    await user.tab();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("dialog", { name: "Example modal" })).toBeVisible();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Example modal" })).not.toBeInTheDocument();
    expect(preview).toBeVisible();
    await user.keyboard("{Escape}");
    expect(preview).not.toBeInTheDocument();
  });

  it("shows check details from the latest commit bar", async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><LatestCommitBar sha="abcdef012345" commitTo="/commit" historyTo="/history"
      commit={{ author: "Alex", subject: "Align navigation", authoredAt: "2026-11-20T12:00:00Z", body: "  ", checks: {
        summary: { status: "failed", passed: 0, failed: 1, pending: 0, total: 1, runs: [
          { run_id: "test", pipeline_id: "test", name: "Test", status: "failed", event: "push", created_at: "2026-11-20T12:00:00Z" },
        ] },
        runHref: run => `/checks/${run.run_id}`,
      } }}/></MemoryRouter>);
    expect(screen.queryByRole("button", { name: "Show commit message" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Commit history" })).toHaveAttribute("href", "/history");
    await user.click(screen.getByRole("button", { name: "Checks · Failed" }));
    expect(within(screen.getByRole("dialog", { name: "Checks" })).getByRole("link", { name: "Details for Test" }))
      .toHaveAttribute("href", "/checks/test");
  });

  it("renders CounterLabel, Label, StateLabel and BranchChip with semantic classes", () => {
    const { container } = render(
      <div>
        <CounterLabel>12</CounterLabel>
        <CounterLabel scheme="secondary">3</CounterLabel>
        <Label variant="accent">ui-system</Label>
        <StateLabel status="merged" size="small">Merged</StateLabel>
        <BranchChip>feat/primer-ui</BranchChip>
      </div>,
    );

    expect(container.querySelector(".af-counter")?.textContent).toBe("12");
    expect(container.querySelector(".af-counter--secondary")?.textContent).toBe("3");
    expect(container.querySelector(".af-label--accent")?.textContent).toBe("ui-system");
    expect(container.querySelector(".af-state-label--merged.af-state-label--small")?.textContent).toBe("Merged");
    expect(container.querySelector(".af-branch-chip")?.textContent).toBe("feat/primer-ui");
  });

  it("renders BorderBox with header, hoverable rows and danger variant", () => {
    const { container } = render(
      <BorderBox danger>
        <BorderBoxHeader>Danger Zone</BorderBoxHeader>
        <BorderBoxRow hoverable>Delete organization</BorderBoxRow>
      </BorderBox>,
    );

    expect(container.querySelector(".af-box--danger")).not.toBeNull();
    expect(container.querySelector(".af-box__header")?.textContent).toBe("Danger Zone");
    expect(container.querySelector(".af-box__row--hover")?.textContent).toBe("Delete organization");
  });

  it("renders Subhead with heading, description, actions and danger style", () => {
    const { container } = render(
      <Subhead
        heading="Organization profile"
        description="Manage workspace identity"
        actions={<button type="button">Save</button>}
        danger
      />,
    );

    expect(container.querySelector(".af-subhead--danger")).not.toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: "Organization profile" })).toBeTruthy();
    expect(screen.getByText("Manage workspace identity")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
  });

  it("renders UnderlineNav with coral active state, counters and click switching", () => {
    const onChange = vi.fn();
    render(
      <UnderlineNav
        ariaLabel="Repository sections"
        activeKey="code"
        onChange={onChange}
        items={[
          { key: "code", label: "Code" },
          { key: "changesets", label: "Changesets", counter: 6 },
          { key: "disabled", label: "Settings", disabled: true },
        ]}
      />,
    );

    const codeBtn = screen.getByRole("button", { name: "Code" });
    const changesetsBtn = screen.getByRole("button", { name: /Changesets/ });
    const disabledBtn = screen.getByRole("button", { name: "Settings" });

    expect(codeBtn.getAttribute("aria-current")).toBe("page");
    expect(changesetsBtn.getAttribute("aria-current")).toBeNull();
    expect(changesetsBtn.textContent).toContain("6");
    expect(disabledBtn.hasAttribute("disabled")).toBe(true);

    fireEvent.click(changesetsBtn);
    expect(onChange).toHaveBeenCalledWith("changesets");
  });

  it("renders grouped ActionList items with active indicator and click callbacks", () => {
    const onSelect = vi.fn();
    render(
      <ActionList>
        <ActionListGroup title="Organization">
          <ActionListItem active trailingVisual={<CounterLabel>5</CounterLabel>}>
            Members
          </ActionListItem>
          <ActionListItem danger onClick={onSelect}>
            Delete
          </ActionListItem>
        </ActionListGroup>
      </ActionList>,
    );

    expect(screen.getByText("Organization")).toBeTruthy();
    const membersBtn = screen.getByRole("button", { name: /Members/ });
    const deleteBtn = screen.getByRole("button", { name: "Delete" });

    expect(membersBtn.getAttribute("aria-current")).toBe("page");
    expect(deleteBtn.className).toContain("af-action-list__item--danger");

    fireEvent.click(deleteBtn);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("computes 5 proportional DiffStat blocks across zero, small and large totals", () => {
    expect(computeDiffStatBlocks(0, 0)).toEqual(["neutral", "neutral", "neutral", "neutral", "neutral"]);
    expect(computeDiffStatBlocks(1, 2)).toEqual(["add", "del", "del", "neutral", "neutral"]);
    expect(computeDiffStatBlocks(10, 0)).toEqual(["add", "add", "add", "add", "add"]);
    expect(computeDiffStatBlocks(0, 8)).toEqual(["del", "del", "del", "del", "del"]);
    expect(computeDiffStatBlocks(99, 1)).toEqual(["add", "add", "add", "add", "del"]);
    expect(computeDiffStatBlocks(1, 99)).toEqual(["add", "del", "del", "del", "del"]);
  });

  it("renders DiffStat, FileStatusBadge and ButtonGroup with semantic markup", () => {
    const { container } = render(
      <div>
        <DiffStat additions={6} deletions={3} />
        <FileStatusBadge status="added" />
        <FileStatusBadge status="modified" />
        <FileStatusBadge status="deleted" />
        <FileStatusBadge status="renamed" />
        <ButtonGroup ariaLabel="View mode">
          <button type="button" className="af-button">Unified</button>
          <button type="button" className="af-button">Split</button>
        </ButtonGroup>
      </div>,
    );

    expect(screen.getByLabelText("+6 -3")).toBeTruthy();
    expect(container.querySelectorAll(".af-diff-stat__block")).toHaveLength(5);
    expect(container.querySelector(".af-file-status--added")?.textContent).toBe("A");
    expect(container.querySelector(".af-file-status--modified")?.textContent).toBe("M");
    expect(container.querySelector(".af-file-status--deleted")?.textContent).toBe("D");
    expect(container.querySelector(".af-file-status--renamed")?.textContent).toBe("R");
    expect(screen.getByRole("group", { name: "View mode" })).toBeTruthy();
  });

  it("supports FilterBar submit, debounce and clear with focus restoration", () => {
    vi.useFakeTimers();
    const onChange = vi.fn();
    const onSubmit = vi.fn();
    const onClear = vi.fn();

    const { rerender } = render(
      <FilterBar
        value="is:open"
        onChange={onChange}
        onSubmit={onSubmit}
        onClear={onClear}
        ariaLabel="Filter changesets"
        debounceMs={200}
      />,
    );

    const input = screen.getByRole("textbox", { name: "Filter changesets" });
    fireEvent.change(input, { target: { value: "is:merged" } });
    expect(onChange).toHaveBeenCalledWith("is:merged");

    rerender(
      <FilterBar
        value="is:merged"
        onChange={onChange}
        onSubmit={onSubmit}
        onClear={onClear}
        ariaLabel="Filter changesets"
        debounceMs={200}
      />,
    );
    vi.advanceTimersByTime(200);
    expect(onSubmit).toHaveBeenCalledWith("is:merged");

    fireEvent.click(screen.getByRole("button", { name: "Clear filter" }));
    expect(onChange).toHaveBeenCalledWith("");
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith("");
    expect(document.activeElement).toBe(input);

    vi.useRealTimers();
  });
});


describe("Repository toolbar primitives", () => {
  it("opens ActionMenu from the keyboard, skips disabled items, and restores focus after escape or selection", async () => {
    const user = userEvent.setup();
    const select = vi.fn();
    render(<ActionMenu trigger="Actions" ariaLabel="Actions" items={[
      { id: "view", label: "View", href: "#view" },
      { id: "disabled", label: "Unavailable", disabled: true },
      { id: "edit", label: "Edit", onSelect: select },
    ]}/>);
    const trigger = screen.getByRole("button", { name: "Actions" });
    expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    trigger.focus();
    await user.keyboard("{ArrowUp}");
    const menu = screen.getByRole("menu", { name: "Actions" });
    const view = within(menu).getByRole("menuitem", { name: "View" });
    const edit = within(menu).getByRole("menuitem", { name: "Edit" });
    expect(edit).toHaveFocus();
    expect(view).toHaveAttribute("href", "#view");
    await user.keyboard("{ArrowDown}");
    expect(view).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(edit).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    await user.keyboard("{ArrowUp}{Enter}");
    expect(select).toHaveBeenCalledOnce();
    expect(trigger).toHaveFocus();
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("moves selection and focus together in SegmentedControl", async () => {
    const user = userEvent.setup();
    function Example() {
      const [value, setValue] = useState("https");
      return <SegmentedControl ariaLabel="Clone method" value={value} onChange={setValue}
        items={[{ key: "https", label: "HTTPS" }, { key: "ssh", label: "SSH" }, { key: "cli", label: "CLI" }]}/>;
    }
    render(<Example/>);
    const https = screen.getByRole("tab", { name: "HTTPS" });
    const cli = screen.getByRole("tab", { name: "CLI" });
    expect(https).toHaveAttribute("aria-selected", "true");
    https.focus();
    await user.keyboard("{ArrowLeft}");
    expect(cli).toHaveFocus();
    expect(cli).toHaveAttribute("aria-selected", "true");
    expect(https).toHaveAttribute("tabindex", "-1");
    await user.keyboard("{Home}");
    expect(https).toHaveFocus();
    expect(https).toHaveAttribute("aria-selected", "true");
  });

  it("copies the exact read-only value and leaves it selectable on failure", async () => {
    const user = userEvent.setup();
    const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("Clipboard denied"));
    try {
      const props = { ariaLabel: "Clone URL", copyAriaLabel: "Copy URL", copiedLabel: "Copied" };
      const { rerender } = render(<CopyField {...props} value="https://example.com/repo.git"/>);
      expect(screen.getByRole("textbox", { name: "Clone URL" })).toHaveAttribute("readonly");
      await user.click(screen.getByRole("button", { name: "Copy URL" }));
      expect(write).toHaveBeenCalledWith("https://example.com/repo.git");
      expect(screen.getByRole("status")).toHaveTextContent("Copied");
      rerender(<CopyField {...props} value="git clone example"/>);
      expect(screen.getByRole("status")).toBeEmptyDOMElement();
      await user.click(screen.getByRole("button", { name: "Copy URL" }));
      await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(/copyFailed|Could not copy/));
      expect(screen.getByRole("textbox", { name: "Clone URL" })).toBeEnabled();
    } finally {
      write.mockRestore();
    }
  });
});
