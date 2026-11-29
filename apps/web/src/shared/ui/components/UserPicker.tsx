import { useState, type ReactNode } from "react";
import { Search, Users } from "lucide-react";
import { AccountAvatar } from "./AccountAvatar";
import { Popover } from "./index";

export type UserPickerProps = {
  items: Array<{ id: string; label: string; avatarUrl?: string | null }>;
  value: string | null;
  onChange: (value: string | null) => void;
  placeholderLabel: string;
  searchPlaceholder: string;
  emptyLabel: string;
  resetLabel?: string;
  ariaLabel: string;
  triggerIcon?: ReactNode;
};

function UserPickerPanel({ items, value, onChange, searchPlaceholder, emptyLabel, resetLabel }: UserPickerProps) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLocaleLowerCase();
  const matches = items.filter(item => item.label.toLocaleLowerCase().includes(term));

  return <>
    <label className="af-search af-user-picker__search">
      <Search size={16} aria-hidden="true" />
      <input type="search" aria-label={searchPlaceholder} placeholder={searchPlaceholder} value={query}
        onChange={event => setQuery(event.target.value)} />
    </label>
    {matches.length ? <ul className="af-user-picker__list">
      {matches.map(item => <li key={item.id}>
        <button type="button" className="af-picker__action af-user-picker__item" aria-pressed={item.id === value}
          onClick={() => onChange(item.id)}>
          <AccountAvatar userId={item.id} size={20} src={item.avatarUrl} />
          <strong>{item.label}</strong>
        </button>
      </li>)}
    </ul> : <p className="af-user-picker__empty" role="status">{emptyLabel}</p>}
    {resetLabel && <div className="af-picker__footer">
      <button type="button" className="af-picker__action af-picker__footer-action" onClick={() => onChange(null)}>{resetLabel}</button>
    </div>}
  </>;
}

export function UserPicker(props: UserPickerProps) {
  const { items, value, placeholderLabel, ariaLabel, triggerIcon, onChange } = props;
  return <Popover className="af-picker af-user-picker" triggerClassName="af-button af-button--secondary af-picker__trigger"
    ariaLabel={ariaLabel} triggerAriaLabel={ariaLabel} fitViewport
    trigger={<><span className="af-picker__icon" aria-hidden="true">{triggerIcon ?? <Users size={16} />}</span>
      <span className="af-picker__label">{items.find(item => item.id === value)?.label ?? placeholderLabel}</span></>}>
    {dismiss => <UserPickerPanel {...props} onChange={next => { onChange(next); dismiss(); }} />}
  </Popover>;
}
