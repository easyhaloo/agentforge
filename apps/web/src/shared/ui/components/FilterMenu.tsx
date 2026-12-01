import { useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Popover, SearchInput } from "./index";
import { CounterLabel } from "./primer";
import "./list-search.css";

export interface FilterMenuOption {
  value: string;
  label: string;
  description?: string;
  color?: string;
  count?: number;
}

export type FilterMenuProps = {
  label: string;
  title?: string;
  options: readonly FilterMenuOption[];
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyText?: string;
  clearLabel?: string;
  align?: "start" | "end";
  disabled?: boolean;
} & (
  | { multiple?: false; value: string; onChange: (value: string) => void }
  | { multiple: true; value: readonly string[]; onChange: (value: string[]) => void }
);

export function FilterMenu(props: FilterMenuProps) {
  const { label, title = label, disabled, align = "end" } = props;
  const selected = props.multiple ? props.value.length > 0 : props.value !== "";
  return (
    <Popover className="af-filter-menu" triggerClassName={`af-filter-menu__trigger${selected ? " is-selected" : ""}`}
      trigger={<>{label}<ChevronDown size={14} aria-hidden="true" /></>} ariaLabel={title} triggerAriaLabel={title}
      disabled={disabled} align={align} fitViewport topLayer dismissOnBlur>
      {dismiss => <FilterMenuPanel {...props} title={title} dismiss={dismiss} />}
    </Popover>
  );
}

function FilterMenuPanel(props: FilterMenuProps & { title: string; dismiss: () => void }) {
  const { title, options, searchPlaceholder, emptyText, clearLabel, dismiss, searchable = options.length > 6 } = props;
  const { t } = useTranslation("common");
  const [search, setSearch] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const term = search.trim().toLocaleLowerCase();
  const visible = options.filter(option => [option.label, option.description, option.value].some(part => part?.toLocaleLowerCase().includes(term)));
  const selected = (value: string) => props.multiple ? props.value.includes(value) : props.value === value;
  const clear = () => {
    if (props.multiple) props.onChange([]);
    else {
      dismiss();
      props.onChange("");
    }
  };
  const choose = (value: string) => {
    if (props.multiple) props.onChange(selected(value) ? props.value.filter(item => item !== value) : [...props.value, value]);
    else {
      dismiss();
      props.onChange(value);
    }
  };
  const navigate = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.nativeEvent.isComposing) return;
    const buttons = [...(list.current?.querySelectorAll("button") ?? [])];
    const active = buttons.findIndex(button => button === event.target);
    const last = buttons.length - 1;
    switch (event.key) {
      case "ArrowDown": buttons[(active + 1) % buttons.length]?.focus(); break;
      case "ArrowUp": buttons[active <= 0 ? last : active - 1]?.focus(); break;
      case "Home": buttons[0]?.focus(); break;
      case "End": buttons[last]?.focus(); break;
      case "Enter":
        if (!(event.target instanceof HTMLInputElement)) return;
        buttons[0]?.click();
        break;
      default: return;
    }
    event.preventDefault();
  };
  return (
    <div onKeyDown={navigate}>
      <div className="af-filter-menu__heading">{title}</div>
      {searchable && <div className="af-filter-menu__search"><SearchInput value={search} onChange={setSearch}
        placeholder={searchPlaceholder ?? t("listSearch.searchOptions")} /></div>}
      <div className="af-filter-menu__options" ref={list}>
        {visible.map(option => (
          <button type="button" key={option.value} className="af-filter-menu__option" aria-pressed={selected(option.value)} onClick={() => choose(option.value)}>
            <Check size={16} className="af-filter-menu__check" aria-hidden="true" />
            {option.color && <span className="af-filter-menu__dot" style={{ backgroundColor: option.color }} aria-hidden="true" />}
            <span className="af-filter-menu__copy">
              {option.label}
              {option.description && <small>{option.description}</small>}
            </span>
            {option.count !== undefined && <CounterLabel>{option.count}</CounterLabel>}
          </button>
        ))}
        {visible.length === 0 && <p role="status" className="af-filter-menu__empty">{emptyText ?? t("listSearch.noOptions")}</p>}
        {clearLabel && <button type="button" className="af-filter-menu__option af-filter-menu__clear" onClick={clear}>{clearLabel}</button>}
      </div>
    </div>
  );
}
