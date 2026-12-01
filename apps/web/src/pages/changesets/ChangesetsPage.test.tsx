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
    <ChangesetsPage organization={organization} onNotify={() => {}} />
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

  it("renders the list in the language the reader chose", async () => {
    await i18n.changeLanguage("zh-CN");
    try {
      expect(renderPage("/orgs/demo/changesets")).toContain('>状态<svg');
    } finally {
      await i18n.changeLanguage("en-US");
    }
  });
});
