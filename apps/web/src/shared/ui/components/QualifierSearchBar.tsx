import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { FilterMenu } from "./FilterMenu";
import { SearchInput } from "./index";
import "./list-search.css";

export interface QualifierSearchBarProps {
  value: string;
  onChange: (value: string) => void;
  onSearch: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  allowedQualifiers?: readonly string[];
  presets?: readonly { label: string; query: string; active?: boolean }[];
  filtersLabel?: string;
  trailingAction?: ReactNode;
}

export function QualifierSearchBar({ value, onChange, onSearch, placeholder, ariaLabel, allowedQualifiers, presets, filtersLabel, trailingAction }: QualifierSearchBarProps) {
  const { t } = useTranslation("common");
  const active = presets?.findIndex(preset => preset.active ?? preset.query === value);
  return (
    <div className="af-qualifier-search">
      <div className="af-qualifier-search__controls">
        {!!presets?.length && <FilterMenu label={filtersLabel ?? t("listSearch.filters")} align="start"
          value={active === undefined || active < 0 ? "" : String(active)} options={presets.map((preset, index) => ({ label: preset.label, value: String(index) }))}
          onChange={index => {
            const query = presets[Number(index)]?.query;
            if (query !== undefined) onChange(query);
          }} />}
        <SearchInput className="af-qualifier-search__input" value={value} onChange={onChange} onSearch={onSearch}
          placeholder={placeholder} ariaLabel={ariaLabel} submitButton qualifiers={{ enabled: true, allowedKeys: allowedQualifiers }} />
      </div>
      {trailingAction}
    </div>
  );
}
