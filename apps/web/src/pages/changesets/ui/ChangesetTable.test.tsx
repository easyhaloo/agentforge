import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { StoredChangeset } from "../../../shared/api/identity";
import { ChangesetTable, changesetRows } from "./ChangesetTable";

const stored = (id: string, title: string, status: StoredChangeset["status"] = "draft"): StoredChangeset => ({
  changeset: {
    id, created_by: "user-owner", repository: "team/repo", title,
    revisions: [], evaluations: [], evidence: [], reviews: [], audit: [],
  },
  status, version: 1, created_at: "2026-11-17T09:00:00.000Z", updated_at: "2026-11-17T09:00:00.000Z",
});

const renderTable = (items: StoredChangeset[]) => renderToStaticMarkup(
  <MemoryRouter initialEntries={["/orgs/demo/changesets"]}>
    <ChangesetTable
      items={items}
      emptyText="No changesets yet."
      pathFor={({ id }) => `/orgs/demo/changesets/${id}`}
      onOpen={() => {}}
    />
  </MemoryRouter>,
);

describe("changeset list table", () => {
  it("shows the rows the server sent", () => {
    const html = renderTable([stored("CS-1", "Server row one"), stored("CS-2", "Server row two")]);
    expect(html).toContain("Server row one");
    expect(html).toContain("Server row two");
    expect(html).toContain("CS-1");
  });

  it("shortens the ID, formats the revision in monospace, and hides its internal ref", () => {
    const id = "12345678abcdef9012345678abcdef90";
    const item = stored(id, "Tracked change");
    const ref = `refs/agentforge/changesets/${id}/a`.padEnd(105, "a");
    item.changeset.revisions.push({ id: "r1", ref, commit_sha: "0123456789ab".padEnd(40, "c"), created_at: item.created_at });

    const html = renderTable([item]);
    expect(html).toContain(`<small class="mono" title="${id}">12345678</small>`);
    expect(html).toContain('<span class="mono">0123456789ab</span>');
    expect(html).not.toContain(ref);
    expect(changesetRows([item])[0]?.source).toBeUndefined();
    item.changeset.source_branch = "release";
    expect(changesetRows([item])[0]?.source).toBe("release");
  });

  it("shows the primary target, a repository count, branch pairs and the current joint revision", () => {
    const item = stored("CS-1", "Ship both");
    item.changeset.targets = [{ repository: "team/repo", base_branch: "stable", source_branch: "fix" }];
    item.changeset.revisions.push({ id: "r1", ref: "fix", commit_sha: "a".repeat(40), created_at: item.created_at });
    expect(renderTable([item])).not.toContain("+1 repo");
    item.changeset.targets.push({ repository: "team/web", base_branch: "main", source_branch: "client" });
    const html = renderTable([item]);
    expect(html).toContain("+1 repo");
    expect(html).toContain('title="team/repo: stable ← fix\nteam/web: main ← client"');
    expect(html).toContain("r1 · aaaaaaaaaaaa");
  });

  it("does not filter the rows in the browser: the server decides what a list contains", () => {
    const items = [stored("CS-1", "Row the server sent"), stored("CS-2", "Another row")];
    expect(changesetRows(items)).toHaveLength(items.length);
  });

  it("shows the status the server reports, not one the browser derives", () => {
    // A stored changeset that looks merged, but the server says it is still a draft.
    const item = stored("CS-1", "Server status wins", "draft");
    item.changeset.merge = { id: "m-1", revision_id: "r-1", actor: "user-owner", target_ref: "main", commit_sha: "abc123", created_at: "2026-11-17T09:00:00.000Z" };

    const html = renderTable([item]);

    expect(html).toContain('<span class="af-label">Draft</span>');
    expect(html).not.toContain("Merged");
  });
});
