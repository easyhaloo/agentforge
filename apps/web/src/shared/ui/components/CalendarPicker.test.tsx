import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import i18n from "../../../locales";
import { CalendarPicker } from "./CalendarPicker";

const props = { placeholderLabel: "Any date", ariaLabel: "Choose a date" };

beforeAll(() => i18n.changeLanguage("en-US"));
afterEach(() => vi.useRealTimers());

it("opens at the selected month and honors labels, month navigation, year limits, and disabled days", () => {
  const onChange = vi.fn();
  render(<CalendarPicker {...props} value="2024-01-12" selectedLabel="January 12" onChange={onChange}
    minYear={2024} maxYear={2025} monthLabels={["Month one"]} weekdayLabels={["Day one"]}
    isDateDisabled={day => day === "2024-02-28"} />);
  const trigger = screen.getByRole("button", { name: props.ariaLabel });
  expect(trigger).toHaveTextContent("January 12");
  fireEvent.click(trigger);
  const panel = within(screen.getByRole("dialog", { name: props.ariaLabel }));
  expect(panel.getByRole("combobox", { name: "Month" })).toHaveFocus();
  expect(panel.getByRole("option", { name: "Month one" })).toBeInTheDocument();
  expect(panel.getByText("Day one")).toBeInTheDocument();
  expect(panel.getByRole("button", { name: "2024-01-12" })).toHaveAttribute("aria-pressed", "true");
  expect(panel.getByRole("button", { name: "2023-12-31" })).toBeDisabled();
  expect(panel.getByRole("button", { name: "Previous month" })).toBeDisabled();
  fireEvent.change(panel.getByRole("combobox", { name: "Year" }), { target: { value: "2025" } });
  expect(panel.getByRole("button", { name: "2025-01-12" })).toBeInTheDocument();
  fireEvent.change(panel.getByRole("combobox", { name: "Year" }), { target: { value: "2024" } });
  fireEvent.click(panel.getByRole("button", { name: "Next month" }));
  expect(panel.getByRole("button", { name: "2024-02-28" })).toBeDisabled();
  expect(panel.queryByRole("button", { name: "Today" })).not.toBeInTheDocument();
  fireEvent.click(panel.getByRole("button", { name: "2024-02-29" }));
  expect(onChange).toHaveBeenCalledWith("2024-02-29");
  expect(trigger).toHaveFocus();
});

it("supports Today, Clear, Escape, and outside dismissal", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2024, 1, 15, 12));
  const onChange = vi.fn();
  const { rerender } = render(<CalendarPicker {...props} value={null} onChange={onChange} clearLabel="Clear" todayLabel="Today" />);
  const trigger = screen.getByRole("button", { name: props.ariaLabel });
  expect(trigger).toHaveTextContent("Any date");
  fireEvent.click(trigger);
  expect(screen.getByRole("button", { name: "2024-02-15" })).toHaveAttribute("aria-current", "date");
  fireEvent.click(screen.getByRole("button", { name: "Today" }));
  expect(onChange).toHaveBeenLastCalledWith("2024-02-15");
  rerender(<CalendarPicker {...props} value="2024-02-15" onChange={onChange} clearLabel="Clear" todayLabel="Today"
    isDateDisabled={day => day === "2024-02-15"} />);
  expect(trigger).toHaveTextContent("2024-02-15");
  fireEvent.click(trigger);
  expect(screen.getByRole("button", { name: "Today" })).toBeDisabled();
  fireEvent.keyDown(screen.getByRole("combobox", { name: "Month" }), { key: "Escape" });
  expect(trigger).toHaveFocus();
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole("button", { name: "Clear" }));
  expect(onChange).toHaveBeenLastCalledWith(null);
  fireEvent.click(trigger);
  fireEvent.pointerDown(document.body);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
