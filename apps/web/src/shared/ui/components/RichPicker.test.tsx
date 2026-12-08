import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import "../../../locales";
import { RichPicker } from "./RichPicker";

it("names the trigger with its field and selection and associates the external status", () => {
  render(<><span id="field">Branch</span><span id="status">Loading branches</span>
    <RichPicker disabled label="Branch" aria-labelledby="field" aria-describedby="status" value=""
      options={[{ value: "", label: "No branch" }]} onChange={() => {}} /></>);
  const trigger = screen.getByRole("button", { name: "Branch No branch" });
  expect(trigger).toBeDisabled();
  expect(trigger).toHaveAccessibleDescription("Loading branches");
});
