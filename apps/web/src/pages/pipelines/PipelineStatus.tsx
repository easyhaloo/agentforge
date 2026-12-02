import { Octicon } from "../../shared/ui/components/Octicon";
import { useTranslation } from "react-i18next";
import { pipelineStateKey } from "./pipeline-states";
import "./pipeline-status.css";

export function PipelineStatus({ state, size = 16 }: { state: string; size?: number }) {
  const { t } = useTranslation("pipelines");
  const status = pipelineStateKey(state);
  const label = t(status);
  const props = { className: "pipeline-status-icon", "data-state": status, role: "img", "aria-label": label } as const;
  if (status === "running") {
    return <svg {...props} width={size} height={size} viewBox="0 0 16 16" fill="currentColor">
      <title>{label}</title>
      <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="2" opacity=".5" />
      <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="2" pathLength="4" strokeDasharray="1 3" />
      <circle cx="8" cy="8" r="4" />
    </svg>;
  }
  const icon = status === "succeeded" ? "check-circle-fill"
    : status === "failed" ? "x-circle-fill"
    : status === "timed_out" ? "clock"
    : status === "waiting" ? "hourglass"
    : status === "cancelled" ? "circle-slash"
    : "circle";
  return <Octicon name={icon} className="pipeline-status-icon" data-state={status} label={label} size={size} />;
}
