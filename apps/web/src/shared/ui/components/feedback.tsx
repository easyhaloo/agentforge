import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";

import { IconButton } from "./index";
import { Octicon, type OcticonName } from "./Octicon";

export type FeedbackStatus = "info" | "success" | "warning" | "error";

const feedbackIcons = { info: "info", success: "check", warning: "alert", error: "x" } satisfies Record<FeedbackStatus, OcticonName>;

export interface AlertProps {
  status?: FeedbackStatus;
  title?: string;
  children: ReactNode;
  closable?: boolean;
  /** When true, the close button hides the banner immediately; non-closable banners cannot be dismissed. */
  dismissible?: boolean;
  onClose?: () => void;
  className?: string;
}

export function Alert({
  status = "info",
  title,
  children,
  closable = false,
  dismissible = true,
  onClose,
  className = "",
}: AlertProps) {
  const { t } = useTranslation("common");
  const [visible, setVisible] = useState(true);
  if (!visible) return null;
  const close = () => {
    if (!dismissible) return;
    setVisible(false);
    onClose?.();
  };
  const showClose = closable && dismissible;
  return (
    <div className={`af-alert af-alert--${status} ${className}`.trim()} role={status === "error" ? "alert" : "status"}>
      <span className="af-alert__icon" aria-hidden="true"><Octicon name={feedbackIcons[status]} /></span>
      <div className="af-alert__content">
        {title && <strong className="af-alert__title">{title}</strong>}
        <div>{children}</div>
      </div>
      {showClose && <button type="button" className="af-alert__close" aria-label={t("common:components.dismissMessage")} onClick={close}><Octicon name="x" /></button>}
    </div>
  );
}

export function Empty({
  title,
  description,
  action,
  icon,
  className = "",
}: {
  title?: string;
  description?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
  className?: string;
}) {
  const { t } = useTranslation("common");
  return (
    <div className={`af-empty ${className}`.trim()} role="status">
      <div className="af-empty__icon" aria-hidden="true">{icon ?? <Octicon name="inbox" size={24} />}</div>
      <strong className="af-empty__title">{title ?? t("common:components.noData")}</strong>
      {description && <div className="af-empty__description">{description}</div>}
      {action && <div className="af-empty__action">{action}</div>}
    </div>
  );
}

export function Skeleton({
  width = "100%",
  height = 16,
  circle = false,
  lines = 1,
  className = "",
}: {
  width?: number | string;
  height?: number | string;
  circle?: boolean;
  lines?: number;
  className?: string;
}) {
  return (
    <span className={`af-skeleton-group ${className}`.trim()} aria-hidden="true">
      {Array.from({ length: Math.max(1, Math.floor(lines)) }, (_, index) => (
        <span
          key={index}
          className={`af-skeleton ${circle ? "af-skeleton--circle" : ""}`}
          style={{
            width: typeof width === "number" ? `${width}px` : width,
            height: typeof height === "number" ? `${height}px` : height,
          }}
        />
      ))}
    </span>
  );
}

export function Loading({
  label,
  size = "medium",
  overlay = false,
  className = "",
}: {
  label?: string;
  size?: "small" | "medium" | "large";
  overlay?: boolean;
  className?: string;
}) {
  const { t } = useTranslation("common");
  return (
    <div className={`af-loading ${overlay ? "af-loading--overlay" : ""} ${className}`.trim()} role="status" aria-live="polite">
      <span className={`af-loading__spinner af-loading__spinner--${size}`} aria-hidden="true" />
      <span className="af-loading__label">{label ?? t("common:components.loadingLabel")}</span>
    </div>
  );
}

export interface NotificationInput {
  status?: FeedbackStatus;
  title?: string;
  message: ReactNode;
  duration?: number;
}

interface NotificationRecord extends NotificationInput {
  id: number;
}

interface NotificationContextValue {
  notify: (notification: NotificationInput) => number;
  dismiss: (id: number) => void;
}

const NotificationContext = createContext<NotificationContextValue | null>(null);

export function NotificationProvider({
  children,
  placement = "top-right",
  maxVisible = 5,
}: {
  children: ReactNode;
  placement?: "top-right" | "top-left" | "bottom-right" | "bottom-left";
  maxVisible?: number;
}) {
  const { t } = useTranslation("common");
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
    timers.current.delete(id);
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback((notification: NotificationInput) => {
    const id = nextId.current++;
    const duration = notification.duration ?? 4500;
    setItems((current) => [...current, { ...notification, id }].slice(-Math.max(1, maxVisible)));
    if (duration > 0) {
      const timer = setTimeout(() => {
        timers.current.delete(id);
        setItems((current) => current.filter((item) => item.id !== id));
      }, duration);
      timers.current.set(id, timer);
    }
    return id;
  }, [maxVisible]);

  useEffect(() => () => {
    timers.current.forEach((timer) => clearTimeout(timer));
    timers.current.clear();
  }, []);

  return (
    <NotificationContext.Provider value={{ notify, dismiss }}>
      {children}
      <div className={`af-notification-viewport af-notification-viewport--${placement}`} role="region" aria-label={t("common:components.notifications")}>
        {items.map((item) => (
          <div key={item.id} className={`af-notification af-notification--${item.status ?? "info"}`} role={item.status === "error" ? "alert" : "status"}>
            <span className="af-notification__icon" aria-hidden="true"><Octicon name={feedbackIcons[item.status ?? "info"]} /></span>
            <div className="af-notification__content">
              {item.title && <strong>{item.title}</strong>}
              <div>{item.message}</div>
            </div>
            <IconButton icon="x" size="small" aria-label={t("common:components.dismissNotification")} onClick={() => dismiss(item.id)} />
          </div>
        ))}
      </div>
    </NotificationContext.Provider>
  );
}

export function useNotification() {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error("useNotification must be used within NotificationProvider");
  }
  return context;
}
