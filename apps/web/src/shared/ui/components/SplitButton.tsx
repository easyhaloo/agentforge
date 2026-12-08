import { Button } from "./index";
import { Octicon } from "./Octicon";
import { ActionMenu, ButtonGroup } from "./primer";
import "./SplitButton.css";

export interface SplitButtonProps<T extends string | boolean> {
  ariaLabel: string;
  value: T;
  options: readonly { value: T; label: string; description?: string }[];
  onChange: (value: T) => void;
  submitDisabled?: boolean;
  loading?: boolean;
  loadingLabel?: string;
}

export function SplitButton<T extends string | boolean>({
  ariaLabel, value, options, onChange, submitDisabled, loading, loadingLabel,
}: SplitButtonProps<T>) {
  const selected = options.find(option => option.value === value);
  return <ButtonGroup ariaLabel={ariaLabel} className="af-split-button">
    <Button type="submit" variant="primary" disabled={submitDisabled || !selected} loading={loading}>
      {(loading && loadingLabel) || selected?.label}
    </Button>
    <ActionMenu ariaLabel={ariaLabel} disabled={loading} triggerVariant="primary" trigger={<Octicon name="chevron-down" />} items={options.map(option => ({
      id: String(option.value), label: option.label, description: option.description,
      checkable: "radio", checked: value === option.value, icon: <Octicon name="check" />,
      onSelect: () => onChange(option.value),
    }))} />
  </ButtonGroup>;
}
