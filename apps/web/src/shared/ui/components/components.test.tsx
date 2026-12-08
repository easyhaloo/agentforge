import "@testing-library/jest-dom/vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { act, fireEvent, render, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import i18n from "../../../locales";
import {
  Button,
  ConfirmDialog,
  DataTable,
  Drawer,
  DatePicker,
  IconButton,
  Input,
  Modal,
  Popover,
  SearchInput,
  Select,
  type SearchInputProps,
  Tabs,
  getNextEnabledTabIndex,
  getFocusTrapTargetIndex,
} from "./index";
import { Checkbox, RadioGroup, Switch, TextArea } from "./form-controls";
import { Alert, Empty, Loading, Skeleton, NotificationProvider, useNotification } from "./feedback";

beforeAll(async () => {
  await i18n.changeLanguage("en-US");
});

function ControlledSearch({ value: initialValue = "", ...props }: SearchInputProps) {
  const [value, setValue] = useState(initialValue);
  return <SearchInput {...props} value={value} onChange={next => {
    setValue(next);
    props.onChange?.(next);
  }} />;
}

describe("SearchInput", () => {
  afterEach(() => vi.useRealTimers());

  it("debounces trimmed queries, submits Enter immediately and restores focus after clearing", () => {
    vi.useFakeTimers();
    const onChange = vi.fn();
    const onSearch = vi.fn();
    const screen = render(<ControlledSearch onChange={onChange} onSearch={onSearch} />);
    const input = screen.getByRole("textbox", { name: "Search..." });
    fireEvent.change(input, { target: { value: "  test  " } });
    expect(onChange).toHaveBeenLastCalledWith("  test  ");
    act(() => vi.advanceTimersByTime(299));
    expect(onSearch).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(onSearch.mock.calls).toEqual([["test"]]);

    fireEvent.change(input, { target: { value: "next" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSearch).toHaveBeenLastCalledWith("next");
    act(() => vi.advanceTimersByTime(300));
    expect(onSearch).toHaveBeenCalledTimes(2);

    const clear = screen.getByRole("button", { name: "Clear search" });
    clear.focus();
    fireEvent.click(clear);
    expect(onChange).toHaveBeenLastCalledWith("");
    expect(onSearch).toHaveBeenLastCalledWith("");
    expect(document.activeElement).toBe(input);
    act(() => vi.advanceTimersByTime(300));
    expect(onSearch).toHaveBeenCalledTimes(3);
  });

  it("opens a dialog trigger on click or slash outside editable controls", () => {
    const onTrigger = vi.fn();
    const screen = render(<>
      <SearchInput mode="trigger" onTrigger={onTrigger} triggerHint={{ prefix: "Type", suffix: "to search" }}
        shortcut={{ key: "/", placement: "inline-hint", globalListen: true }} />
      <input aria-label="Other field" />
    </>);
    const trigger = screen.getByRole("button", { name: "Type / to search" });
    expect(trigger.tagName).toBe("BUTTON");
    expect(trigger.getAttribute("type")).toBe("button");
    expect(trigger.getAttribute("aria-haspopup")).toBe("dialog");
    expect(trigger.getAttribute("aria-keyshortcuts")).toBe("/");
    expect(trigger.querySelector("kbd")?.textContent).toBe("/");
    fireEvent.click(trigger);
    fireEvent.keyDown(trigger, { key: "/" });
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "/" });
    fireEvent.keyDown(trigger, { key: "/", ctrlKey: true });
    fireEvent.keyDown(trigger, { key: "/", repeat: true });
    fireEvent.keyDown(trigger, { key: "/", isComposing: true });
    expect(onTrigger).toHaveBeenCalledTimes(2);
  });

  it("focuses the input with the trailing shortcut and swaps the key hint for clear", () => {
    const screen = render(<ControlledSearch ariaLabel="Go to file"
      shortcut={{ key: "T", placement: "trailing", globalListen: true }} />);
    const input = screen.getByRole("textbox", { name: "Go to file" });
    expect(screen.container.querySelector("kbd")?.textContent).toBe("T");
    fireEvent.keyDown(document.body, { key: "t" });
    expect(document.activeElement).toBe(input);
    fireEvent.change(input, { target: { value: "src" } });
    expect(screen.container.querySelector("kbd")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.container.querySelector("kbd")?.textContent).toBe("T");
  });

  it("highlights qualifier values, honors allowed keys and waits for IME composition", () => {
    vi.useFakeTimers();
    const onSearch = vi.fn();
    const props = { value: "is:pr state:open", onSearch };
    const screen = render(<ControlledSearch {...props} qualifiers={{ enabled: true }} />);
    const input = screen.getByRole("textbox");
    const tokens = () => Array.from(screen.container.querySelectorAll("mark"), mark => mark.textContent);
    expect(tokens()).toEqual(["pr", "open"]);
    expect(screen.container.querySelector(".af-search__highlight")?.getAttribute("aria-hidden")).toBe("true");
    screen.rerender(<ControlledSearch {...props} qualifiers={{ enabled: true, allowedKeys: ["state"] }} />);
    expect(tokens()).toEqual(["open"]);

    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: "is:pr state:open 中文" } });
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    act(() => vi.advanceTimersByTime(300));
    expect(tokens()).toEqual([]);
    expect(onSearch).not.toHaveBeenCalled();
    fireEvent.compositionEnd(input);
    act(() => vi.advanceTimersByTime(300));
    expect(tokens()).toEqual(["open"]);
    expect(onSearch.mock.calls).toEqual([["is:pr state:open 中文"]]);
  });

  it("submits immediately through the attached button and supports a filled clear button", () => {
    vi.useFakeTimers();
    const onSearch = vi.fn();
    const screen = render(<ControlledSearch onSearch={onSearch} submitButton clearButtonStyle="filled" />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "is:pr" } });
    expect(screen.getByRole("button", { name: "Clear search" }).classList.contains("af-search__clear--filled")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    expect(onSearch.mock.calls).toEqual([["is:pr"]]);
    act(() => vi.advanceTimersByTime(300));
    expect(onSearch).toHaveBeenCalledTimes(1);
  });
});

describe("shared UI primitives", () => {
  it("renders buttons with a stable type, variant and loading contract", () => {
    const html = renderToStaticMarkup(<Button variant="primary" loading>Save</Button>);
    expect(html).toContain('type="button"');
    expect(html).toContain("af-button--primary");
    expect(html).toContain('disabled=""');
    expect(html).toContain('aria-busy="true"');
  });

  it("renders a named icon-only button with shared variants and native disabled behavior", () => {
    const onClick = vi.fn();
    const view = render(<IconButton icon="x" aria-label="Remove" onClick={onClick} />);
    const button = view.getByRole("button", { name: "Remove" });
    expect(button).toHaveClass("af-button--ghost");
    expect(button).toHaveAttribute("title", "Remove");
    expect(button.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    fireEvent.click(button);
    view.rerender(<IconButton icon="x" aria-label="Remove" variant="danger" disabled onClick={onClick} />);
    expect(button).toHaveClass("af-button--danger");
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("keeps inactive buttons focusable, annotated and clickable", async () => {
    const onInactiveClick = vi.fn();
    const html = renderToStaticMarkup(
      <Button inactive inactiveReason="Only owners can do this" onInactiveClick={onInactiveClick}>Pause</Button>,
    );
    expect(html).toContain("af-button--inactive");
    expect(html).not.toContain('disabled=""');
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain('role="tooltip"');
    expect(html).toContain("Only owners can do this");
    const screen = render(<Button inactive inactiveReason="Only owners" onInactiveClick={onInactiveClick}>Pause</Button>);
    await act(async () => {
      screen.getByRole("button").click();
    });
    expect(onInactiveClick).toHaveBeenCalledTimes(1);
  });

  it("still lets regular buttons receive native clicks", async () => {
    const onClick = vi.fn();
    const screen = render(<Button onClick={onClick}>Save</Button>);
    await act(async () => {
      screen.getByRole("button").click();
    });
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("renders labelled input validation and hint relationships", () => {
    const error = renderToStaticMarkup(<Input label="Email" name="email" error="Required" />);
    expect(error).toContain('for="email"');
    expect(error).toContain('aria-invalid="true"');
    expect(error).toContain('id="email-error"');
    const hint = renderToStaticMarkup(<Input label="Name" name="name" hint="Shown publicly" />);
    expect(hint).toContain('id="name-hint"');
    expect(hint).toContain("Shown publicly");
  });

  it("renders custom select with proper accessibility attributes", () => {
    const html = renderToStaticMarkup(<Select aria-label="Environment" options={[{ label: "Development", value: "dev" }, { label: "Production", value: "prod", disabled: true }]} />);
    expect(html).toContain('af-select-trigger');
    expect(html).toContain('aria-haspopup="listbox"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('type="button"');
  });

  it("preserves native form semantics for date, textarea and choice controls", () => {
    expect(renderToStaticMarkup(<DatePicker aria-label="Start date" name="start" />)).toContain('type="date"');
    expect(renderToStaticMarkup(<TextArea label="Notes" name="notes" required />)).toContain("af-textarea");
    expect(renderToStaticMarkup(<Checkbox label="Accept terms" checked readOnly />)).toContain('type="checkbox"');
    expect(renderToStaticMarkup(<RadioGroup name="role" options={[{ label: "Member", value: "member" }]} />)).toContain('type="radio"');
    expect(renderToStaticMarkup(<Switch label="Enabled" checked readOnly />)).toContain('role="switch"');
  });

  it("renders modal semantics and accessible feedback states", () => {
    const modal = renderToStaticMarkup(<Modal open title="Confirm action" onCancel={() => undefined}>Proceed?</Modal>);
    expect(modal).toContain('role="dialog"');
    expect(modal).toContain('aria-modal="true"');
    expect(modal).toContain("Confirm action");
    expect(renderToStaticMarkup(<Alert status="error">Request failed</Alert>)).toContain('role="alert"');
    expect(renderToStaticMarkup(<Empty title="No records" />)).toContain("No records");
    expect(renderToStaticMarkup(<Loading label="Loading records" />)).toContain('role="status"');
    expect(renderToStaticMarkup(<Skeleton lines={2} />)).toContain("af-skeleton");
  });

  it("renders drawer and confirmation dialog accessibility contracts", () => {
    const drawer = renderToStaticMarkup(<Drawer open title="Resource details" onClose={() => undefined}>Details</Drawer>);
    expect(drawer).toContain('role="dialog"');
    expect(drawer).toContain('aria-labelledby="');
    expect(drawer).toContain('<h2 id="');
    expect(drawer).toContain(">Resource details</h2>");
    const confirmation = renderToStaticMarkup(<ConfirmDialog open danger description="Remove this member?" onCancel={() => undefined} onConfirm={() => undefined} />);
    expect(confirmation).toContain("Are you sure?");
    expect(confirmation).toContain("Remove this member?");
    expect(confirmation).toContain("af-button--danger");
  });

  it("renders confirm dialog banners and dismiss locks", () => {
    const banner = renderToStaticMarkup(
      <Alert status="error" dismissible={false}>This cannot be undone</Alert>,
    );
    expect(banner).toContain("This cannot be undone");
    expect(banner).not.toContain("aria-label=");
    const dialog = renderToStaticMarkup(
      <ConfirmDialog
        open
        danger
        focusCancel
        lockDismiss
        banner={<Alert status="error" dismissible={false}>Impact</Alert>}
        description="Delete this organization?"
        onCancel={() => undefined}
        onConfirm={() => undefined}
      />,
    );
    expect(dialog).toContain("Impact");
    expect(dialog).toContain('aria-modal="true"');
  });

  it("hides the close button on non-dismissible alerts", () => {
    const locked = renderToStaticMarkup(<Alert status="warning" closable dismissible={false}>Locked state</Alert>);
    expect(locked).not.toContain("af-alert__close");
    const unlocked = renderToStaticMarkup(<Alert status="warning" closable>Closable state</Alert>);
    expect(unlocked).toContain("af-alert__close");
  });

  it("exposes accessible popover trigger relationships", () => {
    const html = renderToStaticMarkup(<Popover trigger="More" ariaLabel="More actions">Menu content</Popover>);
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain("More");
  });

  it("dismisses an open popover on Escape even when focus has left its content", async () => {
    const view = render(<Popover trigger="More" ariaLabel="More actions"><button type="button">Inside</button></Popover>);
    fireEvent.click(view.getByRole("button", { name: "More" }));
    expect(view.getByRole("button", { name: "Inside" })).toBeTruthy();
    // Simulate the focused element being removed so focus falls back to the document body.
    document.body.focus();
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(view.queryByRole("button", { name: "Inside" })).toBeNull());
    expect(view.getByRole("button", { name: "More" }).getAttribute("aria-expanded")).toBe("false");
  });

  it("uses the default hover delays and cancels closing when the pointer enters the panel", () => {
    vi.useFakeTimers();
    try {
      const { getByRole, queryByRole } = render(<Popover triggerMode="hover" trigger="More">Details</Popover>);
      const trigger = getByRole("button", { name: "More" });
      fireEvent.mouseEnter(trigger);
      act(() => vi.advanceTimersByTime(149));
      expect(queryByRole("region")).not.toBeInTheDocument();
      act(() => vi.advanceTimersByTime(1));
      const panel = getByRole("region");
      expect(trigger).toHaveAttribute("aria-controls", panel.id);
      expect(trigger).not.toHaveFocus();
      fireEvent.mouseLeave(trigger);
      act(() => vi.advanceTimersByTime(100));
      fireEvent.mouseEnter(panel);
      act(() => vi.advanceTimersByTime(180));
      expect(panel).toBeVisible();
      fireEvent.mouseLeave(panel);
      act(() => vi.advanceTimersByTime(179));
      expect(panel).toBeVisible();
      act(() => vi.advanceTimersByTime(1));
      expect(panel).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("uses custom hover delays, cancels a pending open, and dismisses pointer-only content on Escape", () => {
    vi.useFakeTimers();
    try {
      const { getByRole, queryByRole } = render(<Popover triggerMode="hover" trigger="More" openDelayMs={30} closeDelayMs={40}>Details</Popover>);
      const trigger = getByRole("button", { name: "More" });
      fireEvent.mouseEnter(trigger);
      fireEvent.mouseLeave(trigger);
      act(() => vi.advanceTimersByTime(30));
      expect(queryByRole("region")).not.toBeInTheDocument();
      fireEvent.mouseEnter(trigger);
      act(() => vi.advanceTimersByTime(30));
      expect(getByRole("region")).toBeVisible();
      fireEvent.mouseLeave(trigger);
      act(() => vi.advanceTimersByTime(39));
      expect(getByRole("region")).toBeVisible();
      act(() => vi.advanceTimersByTime(1));
      expect(queryByRole("region")).not.toBeInTheDocument();
      fireEvent.mouseEnter(trigger);
      act(() => vi.advanceTimersByTime(30));
      expect(getByRole("region")).toBeVisible();
      fireEvent.keyDown(document.body, { key: "Escape" });
      expect(queryByRole("region")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("opens on focus, keeps focus in the container, and restores the trigger on Escape", () => {
    const onClick = vi.fn();
    const { getByRole, queryByRole } = render(<>
      <Popover triggerMode="hover" trigger={<button type="button" onClick={onClick}>More</button>}>
        <a href="/details">Details</a>
      </Popover>
      <button type="button">Outside</button>
    </>);
    const trigger = getByRole("button", { name: "More" });
    act(() => trigger.focus());
    expect(trigger).toHaveFocus();
    fireEvent.click(trigger);
    expect(onClick).toHaveBeenCalledOnce();
    const link = getByRole("link", { name: "Details" });
    act(() => link.focus());
    expect(link).toHaveFocus();
    fireEvent.keyDown(link, { key: "Escape" });
    expect(trigger).toHaveFocus();
    expect(queryByRole("region")).not.toBeInTheDocument();
    const outside = getByRole("button", { name: "Outside" });
    act(() => outside.focus());
    act(() => trigger.focus());
    expect(getByRole("region")).toBeVisible();
    act(() => outside.focus());
    expect(outside).toHaveFocus();
    expect(queryByRole("region")).not.toBeInTheDocument();
  });

  it("preserves a hover Link trigger's click callback and navigation", () => {
    const onClick = vi.fn();
    const { getByRole, getByText } = render(<MemoryRouter><Routes>
      <Route path="/" element={<Popover triggerMode="hover" trigger={<Link to="/details" onClick={onClick}>More</Link>}>
        Preview
      </Popover>} />
      <Route path="/details" element={<p>Destination</p>} />
    </Routes></MemoryRouter>);
    const trigger = getByRole("link", { name: "More" });
    act(() => trigger.focus());
    expect(getByRole("region")).toBeVisible();
    fireEvent.click(trigger);
    expect(onClick).toHaveBeenCalledOnce();
    expect(getByText("Destination")).toBeVisible();
  });

  it("renders accessible shared tabs with roving tab stops", () => {
    const html = renderToStaticMarkup(
      <Tabs
        id="settings"
        value="members"
        onChange={() => undefined}
        ariaLabel="Settings"
        items={[{ key: "members", label: "Members" }, { key: "invitations", label: "Invitations" }]}
      />,
    );
    expect(html).toContain('role="tablist"');
    expect(html).toContain('aria-label="Settings"');
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain('aria-controls="settings-panel"');
    expect(html).toContain('tabindex="-1"');
  });

  it("moves tab focus with wraparound while skipping disabled tabs", () => {
    const items = [{ key: "members", label: "Members" }, { key: "disabled", label: "Disabled", disabled: true }, { key: "audit", label: "Audit" }];
    expect(getNextEnabledTabIndex(items, 0, "ArrowRight")).toBe(2);
    expect(getNextEnabledTabIndex(items, 2, "ArrowRight")).toBe(0);
    expect(getNextEnabledTabIndex(items, 0, "ArrowLeft")).toBe(2);
    expect(getNextEnabledTabIndex(items, 2, "Home")).toBe(0);
    expect(getNextEnabledTabIndex(items, 0, "End")).toBe(2);
  });


  it("keeps modal and drawer keyboard focus inside when focus escapes", () => {
    expect(getFocusTrapTargetIndex(3, 0, true, true)).toBe(2);
    expect(getFocusTrapTargetIndex(3, 2, false, true)).toBe(0);
    expect(getFocusTrapTargetIndex(3, -1, false, false)).toBe(0);
    expect(getFocusTrapTargetIndex(3, -1, true, false)).toBe(2);
    expect(getFocusTrapTargetIndex(3, 1, false, true)).toBeNull();
    expect(getFocusTrapTargetIndex(0, -1, false, false)).toBeNull();
  });

  it("renders data tables with stable row keys and column headers", () => {
    const html = renderToStaticMarkup(<DataTable columns={[{ key: "name", title: "Name", render: (_, row) => <strong>{row.name}</strong> }]} data={[{ id: "one", name: "Example" }]} rowKey="id" showColumnVisibility={false} />);
    expect(html).toContain("<th");
    expect(html).toContain("<strong>Example</strong>");
  });

  it("uses the server total for pagination and passes the existing DataTable callback arguments", () => {
    const onPageChange = vi.fn();
    const table = render(<DataTable columns={[{ key: "name", title: "Name" }]}
      data={[{ id: "one", name: "Example" }]} rowKey="id" showColumnVisibility={false}
      pagination={{ page: 1, pageSize: 20, total: 45 }} onPageChange={onPageChange} />);
    expect(table.getByText("45 items")).toBeVisible();
    expect(table.getByRole("button", { name: "Page 1" })).toHaveAttribute("aria-current", "page");
    expect(table.queryByRole("button", { name: "Page 4" })).toBeNull();
    fireEvent.click(table.getByRole("button", { name: "Page 3" }));
    expect(onPageChange).toHaveBeenCalledWith(3, 20);
  });

  it("provides an accessible notification viewport", () => {
    const html = renderToStaticMarkup(<NotificationProvider><div>Application</div></NotificationProvider>);
    expect(html).toContain('aria-label="Notifications"');
    expect(html).toContain("Application");
  });
});

describe("Toast notifications", () => {
  const statuses = ["info", "success", "warning", "error"] as const;

  function Trigger() {
    const { notify } = useNotification();
    return <button onClick={() => statuses.forEach(status => notify({
      status, title: status, message: `${status} message`, duration: status === "info" ? 500 : 0,
    }))}>Notify</button>;
  }

  afterEach(async () => {
    vi.useRealTimers();
    await act(() => i18n.changeLanguage("en-US"));
  });

  it.each([["en-US", "Dismiss notification"], ["zh-CN", "关闭通知"]])(
    "announces four statuses and dismisses individual notifications in %s", async (locale, closeLabel) => {
      await i18n.changeLanguage(locale);
      vi.useFakeTimers();
      const view = render(<NotificationProvider><Trigger /></NotificationProvider>);
      fireEvent.click(view.getByRole("button", { name: "Notify" }));
      for (const status of statuses) {
        const toast = view.getByText(`${status} message`).closest("[role]");
        expect(toast).toHaveClass(`af-notification--${status}`);
        expect(toast).toHaveAttribute("role", status === "error" ? "alert" : "status");
        expect(toast?.querySelector("strong")).toHaveTextContent(status);
        expect(toast?.querySelector(".af-notification__icon svg")).toBeInTheDocument();
        expect(within(toast as HTMLElement).getByRole("button", { name: closeLabel })).toHaveAttribute("title", closeLabel);
      }
      fireEvent.click(within(view.getByRole("alert")).getByRole("button", { name: closeLabel }));
      expect(view.queryByRole("alert")).toBeNull();
      act(() => vi.advanceTimersByTime(500));
      expect(view.queryByText("info message")).toBeNull();
      expect(view.getAllByRole("status")).toHaveLength(2);
    },
  );
});

describe("Drawer animations", () => {
  it("applies visible class when drawer opens", async () => {
    const { container, rerender } = render(
      <Drawer open={false} title="Test Drawer" onClose={() => undefined}>
        Content
      </Drawer>
    );

    // Initially closed, drawer should not be in DOM
    expect(container.querySelector('.af-drawer')).toBeNull();

    // Open the drawer
    rerender(
      <Drawer open={true} title="Test Drawer" onClose={() => undefined}>
        Content
      </Drawer>
    );

    // After opening, drawer should be mounted with visible class
    await waitFor(() => {
      const drawer = container.querySelector('.af-drawer');
      expect(drawer).not.toBeNull();
      expect(drawer?.classList.contains('af-drawer--visible')).toBe(true);
    });
  });

  it("removes drawer from DOM after exit animation completes", async () => {
    const { container, rerender } = render(
      <Drawer open={true} title="Test Drawer" onClose={() => undefined}>
        Content
      </Drawer>
    );

    // Wait for drawer to be visible
    await waitFor(() => {
      expect(container.querySelector('.af-drawer')).not.toBeNull();
    });

    // Close the drawer
    rerender(
      <Drawer open={false} title="Test Drawer" onClose={() => undefined}>
        Content
      </Drawer>
    );

    // Drawer should still be in DOM but without visible class
    await waitFor(() => {
      expect(container.querySelector('.af-drawer')).not.toBeNull();
      expect(container.querySelector('.af-drawer--visible')).toBeNull();
    });

    // After animation duration, drawer should be unmounted
    await waitFor(() => {
      expect(container.querySelector('.af-drawer')).toBeNull();
    }, { timeout: 1000 });
  });

  it("applies visible class to backdrop when drawer opens", async () => {
    const { container } = render(
      <Drawer open={true} title="Test Drawer" onClose={() => undefined}>
        Content
      </Drawer>
    );

    await waitFor(() => {
      const backdrop = container.querySelector('.af-drawer-backdrop');
      expect(backdrop).not.toBeNull();
      expect(backdrop?.classList.contains('af-drawer-backdrop--visible')).toBe(true);
    });
  });
});
