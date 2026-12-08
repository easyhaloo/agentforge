import type { Page } from "@playwright/test";

/** Resolve a theme token to the same color format as getComputedStyle. */
export function themeColor(page: Page, token: string) {
  return page.evaluate(name => {
    const color = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    if (!CSS.supports("color", color)) throw new Error(`Missing color token ${name}`);
    const probe = document.createElement("span");
    probe.style.color = color;
    document.body.append(probe);
    const resolved = getComputedStyle(probe).color;
    probe.remove();
    return resolved;
  }, token);
}
