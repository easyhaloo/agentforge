import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import "./list-search.css";

export interface PaginationProps {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  previousLabel?: string;
  nextLabel?: string;
  ariaLabel?: string;
  hideOnSinglePage?: boolean;
}

export function Pagination({ page, pageSize, total, onPageChange, previousLabel, nextLabel, ariaLabel, hideOnSinglePage = true }: PaginationProps) {
  const { t } = useTranslation("common");
  const pageCount = pageSize > 0 ? Math.max(1, Math.ceil(total / pageSize)) : 1;
  if (hideOnSinglePage && pageCount === 1) return null;

  const current = Math.max(1, Math.min(page, pageCount));
  const start = Math.max(1, Math.min(current - 2, pageCount - 4));
  const pages = Array.from({ length: Math.min(5, pageCount) }, (_, index) => start + index);
  if (start > 1) pages.unshift(1);
  if (pages[pages.length - 1] < pageCount) pages.push(pageCount);

  return <nav className="af-pagination" aria-label={ariaLabel ?? t("pagination.label")}>
    <button type="button" disabled={current === 1} onClick={() => onPageChange(current - 1)}>
      <ChevronLeft size={16} aria-hidden="true" />{previousLabel ?? t("actions.previous")}
    </button>
    {pages.map((number, index) => <span key={number} className="af-pagination__page">
      {index > 0 && number - pages[index - 1] > 1 && <span aria-hidden="true">...</span>}
      <button type="button" aria-current={current === number ? "page" : undefined}
        aria-label={t("pagination.pageLabel", { page: number })}
        onClick={() => { if (current !== number) onPageChange(number); }}>{number}</button>
    </span>)}
    <button type="button" disabled={current === pageCount} onClick={() => onPageChange(current + 1)}>
      {nextLabel ?? t("actions.next")}<ChevronRight size={16} aria-hidden="true" />
    </button>
  </nav>;
}
