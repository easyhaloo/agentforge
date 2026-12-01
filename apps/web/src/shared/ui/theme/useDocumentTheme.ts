import { useLayoutEffect } from "react";

export function useDocumentTheme(theme: "auto" | "light" | "dark") {
  useLayoutEffect(() => {
    const media = theme === "auto" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    const apply = () => {
      document.documentElement.dataset.theme = media ? (media.matches ? "dark" : "light") : theme;
    };
    apply();
    media?.addEventListener("change", apply);
    return () => {
      media?.removeEventListener("change", apply);
      delete document.documentElement.dataset.theme;
    };
  }, [theme]);
}
