import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import "../../../locales";
import { UserPicker } from "./UserPicker";

const props = {
  items: [{ id: "a", label: "Alice", avatarUrl: "/alice.png" }, { id: "b", label: "Bob" }],
  placeholderLabel: "All users",
  searchPlaceholder: "Find a user…",
  emptyLabel: "No users",
  ariaLabel: "Choose a user",
};

it("opens with search focus, matches names, and reports selection and reset", () => {
  const onChange = vi.fn();
  const { rerender } = render(<UserPicker {...props} value={null} resetLabel="Reset" onChange={onChange} />);
  const trigger = screen.getByRole("button", { name: props.ariaLabel });
  expect(trigger).toHaveTextContent("All users");
  expect(trigger).toHaveAttribute("aria-haspopup", "dialog");
  fireEvent.click(trigger);
  const panel = within(screen.getByRole("dialog", { name: props.ariaLabel }));
  const search = panel.getByRole("searchbox");
  expect(search).toHaveFocus();
  expect(trigger).toHaveAttribute("aria-expanded", "true");
  fireEvent.change(search, { target: { value: "missing" } });
  expect(panel.getByRole("status")).toHaveTextContent("No users");
  fireEvent.change(search, { target: { value: " aLI " } });
  expect(panel.queryByRole("button", { name: "Bob" })).not.toBeInTheDocument();
  const alice = panel.getByRole("button", { name: "Alice" });
  expect(alice.querySelector("img")).toHaveAttribute("src", "/alice.png");
  fireEvent.click(alice);
  expect(onChange).toHaveBeenCalledWith("a");
  expect(trigger).toHaveFocus();
  rerender(<UserPicker {...props} value="a" resetLabel="Reset" onChange={onChange} />);
  expect(trigger).toHaveTextContent("Alice");
  fireEvent.click(trigger);
  expect(screen.getByRole("searchbox")).toHaveValue("");
  expect(screen.getByRole("button", { name: "Alice" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("button", { name: "Reset" }));
  expect(onChange).toHaveBeenLastCalledWith(null);
});

it("dismisses on Escape and outside pointer down without emitting a change", () => {
  const onChange = vi.fn();
  render(<><UserPicker {...props} value={null} onChange={onChange} /><button>Outside</button></>);
  const trigger = screen.getByRole("button", { name: props.ariaLabel });
  fireEvent.click(trigger);
  expect(within(screen.getByRole("dialog")).getAllByRole("button")).toHaveLength(2);
  fireEvent.keyDown(screen.getByRole("searchbox"), { key: "Escape" });
  expect(trigger).toHaveFocus();
  expect(trigger).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(trigger);
  fireEvent.pointerDown(screen.getByRole("button", { name: "Outside" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(onChange).not.toHaveBeenCalled();
});
