import "@testing-library/jest-dom/vitest";
import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import i18n from "../../../locales";
import { MarkdownEditor } from "./MarkdownEditor";

afterEach(() => vi.unstubAllGlobals());

it.each([
  ["Heading", "## note"], ["Bold", "**note**"], ["Italic", "_note_"], ["Quote", "> note"], ["Code", "`note`"],
  ["Link", "[note](url)"], ["Unordered list", "- note"], ["Ordered list", "1. note"], ["Task list", "- [ ] note"],
])("applies %s to the selection and keeps the textarea focused", async (tool, expected) => {
  await i18n.changeLanguage("en-US");
  function Editor() {
    const [value, setValue] = useState("note");
    return <MarkdownEditor label="Description" value={value} onChange={setValue} />;
  }
  // happy-dom exposes a Document constructor from a different realm than its document.
  vi.stubGlobal("Document", document.constructor);
  render(<Editor />);
  const field = screen.getByRole<HTMLTextAreaElement>("textbox");
  field.focus();
  field.select();
  await userEvent.click(screen.getByRole("button", { name: tool }));
  expect(field.value.trim()).toBe(expected);
  expect(field).toHaveFocus();
  await userEvent.click(screen.getByRole("tab", { name: "Preview" }));
  expect(screen.getByRole("tabpanel")).toHaveTextContent("note");
  expect(screen.queryByRole("toolbar")).toBeNull();
});

it("switches by keyboard and localizes empty previews before using a custom renderer", async () => {
  await i18n.changeLanguage("zh-CN");
  const props = { label: "描述", onChange: () => {}, renderPreview: (value: string) => <em>{value}</em> };
  const { rerender } = render(<MarkdownEditor {...props} value=" " />);
  screen.getByRole("tab", { selected: true }).focus();
  await userEvent.keyboard("{ArrowRight}");
  expect(screen.getByRole("tab", { name: "预览" })).toHaveFocus();
  expect(screen.getByRole("tabpanel")).toHaveTextContent("暂无可预览的内容");
  rerender(<MarkdownEditor {...props} value="文本" />);
  expect(screen.getByRole("emphasis")).toHaveTextContent("文本");
});
