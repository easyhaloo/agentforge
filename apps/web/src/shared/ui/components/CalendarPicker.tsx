import { useState } from "react";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Popover } from "./index";

export type CalendarPickerProps = {
  value: string | null;
  onChange: (value: string | null) => void;
  placeholderLabel: string;
  selectedLabel?: string;
  weekdayLabels?: readonly string[];
  monthLabels?: readonly string[];
  clearLabel?: string;
  todayLabel?: string;
  minYear?: number;
  maxYear?: number;
  isDateDisabled?: (isoDate: string) => boolean;
  ariaLabel: string;
};

function calendarDate(year: number, month: number, day = 1) {
  const date = new Date(0);
  date.setUTCFullYear(year, month, day);
  return date;
}

function isoDay(date: Date) {
  return date.toISOString().split("T")[0];
}

function CalendarPanel({ value, onChange, weekdayLabels, monthLabels, clearLabel, todayLabel,
  minYear, maxYear, isDateDisabled }: CalendarPickerProps) {
  const { t, i18n } = useTranslation("common");
  const now = new Date();
  const today = isoDay(calendarDate(now.getFullYear(), now.getMonth(), now.getDate()));
  const selected = value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00Z`) : null;
  const initial = selected && Number.isFinite(selected.getTime()) && isoDay(selected) === value
    ? selected : calendarDate(now.getFullYear(), now.getMonth());
  const firstYear = minYear ?? Math.min(1900, initial.getUTCFullYear(), maxYear ?? Infinity);
  const lastYear = Math.max(firstYear, maxYear ?? Math.max(2100, initial.getUTCFullYear()));
  const [view, setView] = useState(initial);
  const year = Math.min(lastYear, Math.max(firstYear, view.getUTCFullYear()));
  const month = view.getUTCMonth();
  const firstWeekday = calendarDate(year, month).getUTCDay();
  const monthFormat = new Intl.DateTimeFormat(i18n?.language, { month: "long", timeZone: "UTC" });
  const weekdayFormat = new Intl.DateTimeFormat(i18n?.language, { weekday: "short", timeZone: "UTC" });
  const disabled = (date: Date, iso: string) => date.getUTCFullYear() < firstYear || date.getUTCFullYear() > lastYear || isDateDisabled?.(iso);

  return <>
    <div className="af-calendar-picker__navigation">
      <select aria-label={t("common:components.month")} value={month} onChange={event => setView(calendarDate(year, Number(event.target.value)))}>
        {Array.from({ length: 12 }, (_, index) => <option key={index} value={index}>
          {monthLabels?.[index] ?? monthFormat.format(calendarDate(2024, index))}
        </option>)}
      </select>
      <select aria-label={t("common:components.year")} value={year} onChange={event => setView(calendarDate(Number(event.target.value), month))}>
        {Array.from({ length: lastYear - firstYear + 1 }, (_, index) => <option key={index + firstYear}>{index + firstYear}</option>)}
      </select>
      <button type="button" className="af-picker__action" aria-label={t("common:components.previousMonth")}
        disabled={year === firstYear && month === 0} onClick={() => setView(calendarDate(year, month - 1))}>
        <ChevronLeft size={16} aria-hidden="true" />
      </button>
      <button type="button" className="af-picker__action" aria-label={t("common:components.nextMonth")}
        disabled={year === lastYear && month === 11} onClick={() => setView(calendarDate(year, month + 1))}>
        <ChevronRight size={16} aria-hidden="true" />
      </button>
    </div>
    <div className="af-calendar-picker__grid">
      {Array.from({ length: 7 }, (_, index) => <span className="af-calendar-picker__weekday" key={index}>
        {weekdayLabels?.[index] ?? weekdayFormat.format(calendarDate(2024, 0, 7 + index))}
      </span>)}
      {Array.from({ length: 42 }, (_, index) => {
        const date = calendarDate(year, month, index - firstWeekday + 1);
        const iso = isoDay(date);
        const outside = date.getUTCMonth() !== month;
        return <button key={iso} type="button" className="af-picker__action af-calendar-picker__day"
          data-outside={outside || undefined} aria-label={iso} aria-current={iso === today ? "date" : undefined}
          aria-pressed={iso === value} disabled={outside || disabled(date, iso)} onClick={() => onChange(iso)}>
          {date.getUTCDate()}
        </button>;
      })}
    </div>
    {(clearLabel || todayLabel) && <div className="af-picker__footer af-calendar-picker__footer">
      {clearLabel && <button type="button" className="af-picker__action af-picker__footer-action" onClick={() => onChange(null)}>{clearLabel}</button>}
      {todayLabel && <button type="button" className="af-picker__action af-picker__footer-action"
        disabled={disabled(calendarDate(now.getFullYear(), now.getMonth(), now.getDate()), today)} onClick={() => onChange(today)}>{todayLabel}</button>}
    </div>}
  </>;
}

export function CalendarPicker(props: CalendarPickerProps) {
  const { value, selectedLabel, placeholderLabel, ariaLabel, onChange } = props;
  return <Popover className="af-picker af-calendar-picker" triggerClassName="af-button af-button--secondary af-picker__trigger"
    ariaLabel={ariaLabel} triggerAriaLabel={ariaLabel} fitViewport
    trigger={<><Calendar size={16} className="af-picker__icon" aria-hidden="true" />
      <span className="af-picker__label">{selectedLabel || value || placeholderLabel}</span></>}>
    {dismiss => <CalendarPanel {...props} onChange={next => { onChange(next); dismiss(); }} />}
  </Popover>;
}
