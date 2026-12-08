import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, beforeAll } from "vitest";
import type { OrganizationSummary } from "../../shared/api/identity";
import { ChangesetsPage } from "./ChangesetsPage";
import i18n from "../../locales";

beforeAll(async () => {
  await i18n.changeLanguage("en-US");
});

const organization: OrganizationSummary = { id: "org-demo", slug: "demo", name: "AgentForge Demo", role: "owner" };

/** The list page reads its filters from the URL, so the URL alone decides what it shows. */
const renderPage = (entry: string) => renderToStaticMarkup(
  <MemoryRouter initialEntries={[entry]}>
    <ChangesetsPage organization={organization} />
  </MemoryRouter>,
);

describe("changeset list filters", () => {
  it("reads the search term from the URL", () => {
    expect(renderPage("/orgs/demo/changesets?q=needle")).toContain('value="needle"');
  });

  it("reads the status filter from the URL", () => {
    expect(renderPage("/orgs/demo/changesets?status=in_review")).toContain('value="status:in_review"');
  });

  it("shows no status filter as selected when the URL carries none", () => {
    expect(renderPage("/orgs/demo/changesets")).not.toMatch(/is-selected[^>]*aria-label="Filter by status"/);
  });

  it("shows a plain-language summary and leaves creation to the dedicated page", () => {
    const html = renderPage("/orgs/demo/changesets");
    expect(html).toContain("0 changesets");
    expect(html).toContain("Organization-scoped delivery changesets");
    expect(html).not.toContain("Initial branch (optional)");
  });

  it("renders the list in the language the reader chose", async () => {
    await i18n.changeLanguage("zh-CN");
    try {
      const html = renderPage("/orgs/demo/changesets");
      expect(html).toContain('>状态<svg');
      expect(html).toContain("组织范围内的交付变更集");
      expect(html).toContain("所有者");
    } finally {
      await i18n.changeLanguage("en-US");
    }
  });
});
