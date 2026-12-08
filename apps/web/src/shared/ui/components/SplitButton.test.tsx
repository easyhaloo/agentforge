import "@testing-library/jest-dom/vitest";
import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { SplitButton } from "./SplitButton";

const options = [{ value: "ready", label: "Publish" }, { value: "draft", label: "Save draft", description: "Keep editing" }];

it("changes mode by keyboard, restores trigger focus and submits only the selected action", async () => {
  const user = userEvent.setup();
  const submit = vi.fn();
  function Example() {
    const [mode, setMode] = useState("ready");
    return <form onSubmit={event => { event.preventDefault(); submit(mode); }}>
      <SplitButton ariaLabel="Choose action" value={mode} onChange={setMode} options={options} />
    </form>;
  }
  render(<Example />);
  const trigger = screen.getByRole("button", { name: "Choose action" });
  trigger.focus();
  await user.keyboard("{ArrowDown}");
  expect(screen.getByRole("menuitemradio", { checked: true, name: "Publish" })).toHaveFocus();
  await user.keyboard("{ArrowDown}");
  expect(screen.getByRole("menuitemradio", { name: "Save draft" })).toHaveAccessibleDescription("Keep editing");
  await user.keyboard("{Enter}");
  expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
  expect(submit).not.toHaveBeenCalled();
  await user.click(trigger);
  expect(screen.getByRole("menuitemradio", { name: "Save draft" })).toBeChecked();
  await user.keyboard("{Escape}");
  await user.click(screen.getByRole("button", { name: "Save draft" }));
  expect(submit).toHaveBeenCalledExactlyOnceWith("draft");
});

it("keeps modes available for an incomplete form and locks both controls while submitting", () => {
  const props = { ariaLabel: "Choose action", options, value: "ready", onChange: vi.fn() };
  const { rerender } = render(<SplitButton {...props} submitDisabled />);
  expect(screen.getByRole("button", { name: "Publish" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Choose action" })).toBeEnabled();
  rerender(<SplitButton {...props} loading loadingLabel="Publishing" />);
  expect(screen.getByRole("button", { name: "Publishing" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Choose action" })).toBeDisabled();
});
