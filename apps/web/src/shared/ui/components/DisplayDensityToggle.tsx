import { List, Rows3 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "./index";
import { ButtonGroup } from "./primer";
import "./list-search.css";

export type DisplayDensity = "default" | "compact";

export interface DisplayDensityToggleProps {
  value: DisplayDensity;
  onChange: (value: DisplayDensity) => void;
}

const options = [["default", Rows3], ["compact", List]] as const;

export function DisplayDensityToggle({ value, onChange }: DisplayDensityToggleProps) {
  const { t } = useTranslation("common");
  return <ButtonGroup className="af-display-density" ariaLabel={t("displayDensity.label")}>
    {options.map(([density, Icon]) => {
      const label = t(`displayDensity.${density}`);
      return <Button key={density} size="small" title={label} aria-label={label}
        aria-pressed={value === density} onClick={() => onChange(density)}><Icon size={16} aria-hidden="true" /></Button>;
    })}
  </ButtonGroup>;
}
