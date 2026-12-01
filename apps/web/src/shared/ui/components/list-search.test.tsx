import "@testing-library/jest-dom/vitest";
import { useState } from "react";
import { fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { FilterMenu } from "./FilterMenu";
import { ListFilterHeader } from "./ListFilterHeader";
import { QualifierSearchBar } from "./QualifierSearchBar";

const options = [{ label: "Octocat", value: "octocat", color: "red", count: 0 }, { label: "Hubot", value: "hubot", description: "Robot" }];

describe("FilterMenu", () => {
  it("searches options and selects from the input with Enter, restoring focus", async () => {
    const user = userEvent.setup();
    const select = vi.fn();
    render(<FilterMenu label="Author" title="Filter by author" options={options} value="" searchable onChange={select} />);
    const trigger = screen.getByRole("button", { name: "Filter by author" });
    await user.click(trigger);
    const dialog = within(screen.getByRole("dialog", { name: "Filter by author" }));
    const search = dialog.getByRole("textbox");
    expect(search).toHaveFocus();
    await user.type(search, "robot");
    expect(dialog.queryByRole("button", { name: /Octocat/ })).toBeNull();
    await user.keyboard("{Enter}");
    expect(select).toHaveBeenCalledWith("hubot");
    expect(trigger).toHaveFocus();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("supports ArrowUp, ArrowDown, Home, End and Escape", async () => {
    const user = userEvent.setup();
    render(<FilterMenu label="Author" options={options} value="octocat" onChange={vi.fn()} />);
    const trigger = screen.getByRole("button", { name: "Author" });
    await user.click(trigger);
    const first = screen.getByRole("button", { name: "Octocat 0", pressed: true });
    const last = screen.getByRole("button", { name: "Hubot Robot", pressed: false });
    expect(first).toHaveFocus();
    await user.keyboard("{End}");
    expect(last).toHaveFocus();
    await user.keyboard("{Home}");
    expect(first).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(last).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(first).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(trigger).toHaveFocus();
  });

  it("toggles multiple options with Space and clears them without closing", async () => {
    const user = userEvent.setup();
    function Example() {
      const [value, setValue] = useState<string[]>(["octocat"]);
      return <FilterMenu label="Author" options={options} value={value} multiple clearLabel="Clear" onChange={setValue} />;
    }
    render(<Example />);
    await user.click(screen.getByRole("button", { name: "Author" }));
    await user.keyboard("{ArrowDown} ");
    expect(screen.getByRole("button", { name: /Hubot/, pressed: true })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByRole("button", { name: "Octocat 0", pressed: false })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Hubot/, pressed: false })).toBeInTheDocument();
  });

  it("handles empty results and a disabled trigger", async () => {
    const user = userEvent.setup();
    const props = { label: "Author", options: [], value: "", searchable: true, emptyText: "No authors", onChange: vi.fn() };
    const view = render(<FilterMenu {...props} disabled />);
    const trigger = screen.getByRole("button", { name: "Author" });
    expect(trigger).toBeDisabled();
    view.rerender(<FilterMenu {...props} />);
    await user.click(trigger);
    expect(screen.getByRole("status")).toHaveTextContent("No authors");
    await user.keyboard("{Enter}{ArrowDown}");
    expect(props.onChange).not.toHaveBeenCalled();
  });
});

it("renders list state counts including zero, control slots and pressed state", async () => {
  const select = vi.fn();
  render(<ListFilterHeader states={[{ key: "open", label: "Open", count: 0, active: true, onClick: select }]}
    leading={<input aria-label="Select all" type="checkbox" />} filters={<button>Author</button>}
    sort={<button>Sort</button>} trailing={<button>View</button>} />);
  await userEvent.click(screen.getByRole("button", { name: "Open 0", pressed: true }));
  expect(select).toHaveBeenCalledOnce();
  expect(screen.getByRole("checkbox", { name: "Select all" })).toBeInTheDocument();
  for (const name of ["Author", "Sort", "View"]) expect(screen.getByRole("button", { name })).toBeInTheDocument();
});

it("applies presets, highlights full quoted values and waits for IME composition", async () => {
  const submit = vi.fn();
  function Example() {
    const [query, setQuery] = useState("");
    return <QualifierSearchBar value={query} onChange={setQuery} onSearch={submit} ariaLabel="Query"
      allowedQualifiers={["label"]} filtersLabel="Filters" presets={[{ label: "Needs review", query: 'label:"needs review"' }]}
      trailingAction={<button>New item</button>} />;
  }
  render(<Example />);
  await userEvent.click(screen.getByRole("button", { name: "Filters" }));
  await userEvent.click(screen.getByRole("button", { name: "Needs review" }));
  const input = screen.getByRole("textbox", { name: "Query" });
  expect(input).toHaveValue('label:"needs review"');
  expect(document.querySelector("mark")).toHaveTextContent('"needs review"');
  expect(screen.getByRole("button", { name: "New item" })).toBeInTheDocument();
  await waitFor(() => expect(submit).toHaveBeenCalledOnce());
  fireEvent.compositionStart(input);
  fireEvent.change(input, { target: { value: "修复" } });
  fireEvent.keyDown(input, { key: "Enter" });
  fireEvent.click(screen.getByRole("button", { name: /^Search$/ }));
  expect(submit).toHaveBeenCalledOnce();
  fireEvent.compositionEnd(input);
  fireEvent.keyDown(input, { key: "Enter" });
  expect(submit).toHaveBeenLastCalledWith("修复");
});
