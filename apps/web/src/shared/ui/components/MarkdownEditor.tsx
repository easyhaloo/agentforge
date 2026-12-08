import "@github/markdown-toolbar-element";
import { createElement, useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { IconButton, Tabs } from "./index";
import { Octicon } from "./Octicon";
import { TextArea } from "./form-controls";
import "./MarkdownEditor.css";

const toolGroups = [
  [["heading", "header-2"], ["bold", "bold"], ["italic", "italic"]],
  [["quote", "quote"], ["code", "code"], ["link", "link"]],
  [["list-unordered", "unordered-list"], ["list-ordered", "ordered-list"], ["tasklist", "task-list"]],
] as const;

export interface MarkdownEditorProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  renderPreview?: (value: string) => ReactNode;
}

export function MarkdownEditor({ label, value, onChange, placeholder, disabled, renderPreview }: MarkdownEditorProps) {
  const { t } = useTranslation("common");
  const id = useId();
  const [tab, setTab] = useState("write");
  const writing = tab === "write";
  return <div className="af-markdown-editor">
    <label className="af-field__label" htmlFor={`${id}-input`}>{label}</label>
    <div className="af-markdown-editor__box">
      <div className="af-markdown-editor__header">
        <Tabs id={id} ariaLabel={label} value={tab} onChange={setTab} items={[
          { key: "write", label: t("markdownEditor.write") }, { key: "preview", label: t("markdownEditor.preview") },
        ]} />
        {writing && createElement("markdown-toolbar", { for: `${id}-input`, "aria-label": t("markdownEditor.formatting") },
          toolGroups.map(group => <span key={group[0][0]} className="af-markdown-editor__tools">
            {group.map(([icon, style]) => <IconButton key={icon} icon={icon} size="small" type="button" disabled={disabled}
              aria-label={t(`markdownEditor.${icon}`)} data-md-button={style} />)}
          </span>))}
      </div>
      <div className="af-markdown-editor__body" id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${tab}`} tabIndex={writing ? undefined : 0}>
        <div hidden={!writing}><TextArea id={`${id}-input`} aria-label={label} value={value} rows={6} placeholder={placeholder}
          disabled={disabled} onInput={event => onChange(event.currentTarget.value)} /></div>
        {!writing && <div className="af-markdown-editor__preview">{!value.trim() ? t("markdownEditor.empty")
          : renderPreview ? renderPreview(value) : <Markdown remarkPlugins={[remarkGfm]} skipHtml>{value}</Markdown>}</div>}
      </div>
      <div className="af-markdown-editor__footer">
        <Octicon name="markdown" aria-hidden="true" />{t("markdownEditor.supported")}
      </div>
    </div>
  </div>;
}
