import type { ReactNode } from "react";
import { useDocumentTheme } from "../../shared/ui/theme/useDocumentTheme";
import { AuthFlowCanvas } from "./AuthFlowCanvas";
import "./AuthShell.css";

function AuthEmblem() {
  return (
    <div className="auth-emblem" aria-hidden="true">
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
        <path d="M12 3 20 7.5v9L12 21l-8-4.5v-9L12 3Z" stroke="currentColor" strokeWidth="1.6" />
        <path d="m9 12 2 2 4-4" stroke="var(--af-color-text)" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

export function AuthShell({ headingId, title, subtitle, children, footer, mainClassName }: {
  headingId: string;
  title: string;
  subtitle: string;
  children: ReactNode;
  footer: ReactNode;
  mainClassName?: string;
}) {
  useDocumentTheme("auto");

  return (
    <main className={mainClassName ? `auth-shell ${mainClassName}` : "auth-shell"} aria-labelledby={headingId}>
      <AuthFlowCanvas />
      <header className="auth-shell__header">
        <AuthEmblem />
        <h1 id={headingId}>{title}</h1>
        <p>{subtitle}</p>
      </header>
      <div className="auth-shell__card">{children}</div>
      <div className="auth-shell__footer">{footer}</div>
    </main>
  );
}
