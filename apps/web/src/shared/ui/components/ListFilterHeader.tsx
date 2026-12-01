import type { ReactNode } from "react";
import { BorderBoxHeader, CounterLabel } from "./primer";
import "./list-search.css";

export interface ListFilterStateTab {
  key: string;
  label: string;
  count?: number;
  icon?: ReactNode;
  active: boolean;
  onClick: () => void;
}

export interface ListFilterHeaderProps {
  states: readonly ListFilterStateTab[];
  filters?: ReactNode;
  sort?: ReactNode;
  leading?: ReactNode;
  trailing?: ReactNode;
}

export function ListFilterHeader({ states, filters, sort, leading, trailing }: ListFilterHeaderProps) {
  return (
    <BorderBoxHeader className="af-list-filter">
      {(leading || states.length > 0) && <div className="af-list-filter__states">
        {leading}
        {states.map(({ key, label, count, icon, active, onClick }) => (
          <button type="button" key={key} className="af-list-filter__state" aria-pressed={active} onClick={onClick}>
            {icon}{label}{count !== undefined && <CounterLabel>{count}</CounterLabel>}
          </button>
        ))}
      </div>}
      {(filters || sort || trailing) && <div className="af-list-filter__filters">{filters}{sort}{trailing}</div>}
    </BorderBoxHeader>
  );
}
