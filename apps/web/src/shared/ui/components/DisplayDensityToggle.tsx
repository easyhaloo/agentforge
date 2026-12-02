import { Octicon } from "./Octicon";
import { useTranslation } from "react-i18next";
import { Button } from "./index";
import { ButtonGroup } from "./primer";
import "./list-search.css";

export type DisplayDensity = "default" | "compact";

export interface DisplayDensityToggleProps {
  value: DisplayDensity;
  onChange: (value: DisplayDensity) => void;
}

const options = [["default", "rows"], ["compact", "list-unordered"]] as const;

export function DisplayDensityToggle({ value, onChange }: DisplayDensityToggleProps) {
  const { t } = useTranslation("common");
  return <ButtonGroup className="af-display-density" ariaLabel={t("displayDensity.label")}>
    {options.map(([density, iconName]) => {
      const label = t(`displayDensity.${density}`);
      return <Button key={density} size="small" title={label} aria-label={label}
        aria-pressed={value === density} onClick={() => onChange(density)}><Octicon name={iconName} size={16} /></Button>;
    })}
  </ButtonGroup>;
}
