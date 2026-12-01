import { describe, expect, it } from "vitest";
import { CHANGESET_PAGE_SIZE, changesetQueryFilters, readChangesetFilters, writeChangesetFilters } from "./changeset-filters";

describe("changeset list filters live in the URL", () => {
  it("reads the filters and the paging the URL carries", () => {
    expect(readChangesetFilters(new URLSearchParams("kind=pr&q=needle&repository=team%2Frepo&status=closed&reviewer=me&limit=10&offset=30")))
      .toEqual({ kind: "pr", q: "needle", repository: "team/repo", status: "closed", reviewer: "me", limit: 10, offset: 30 });
  });

  it("falls back to the first page and no filter when the URL carries nothing usable", () => {
    expect(readChangesetFilters(new URLSearchParams()))
      .toEqual({ kind: "all", q: "", repository: "", status: "", reviewer: "", limit: CHANGESET_PAGE_SIZE, offset: 0 });
    expect(readChangesetFilters(new URLSearchParams("kind=bad&limit=nonsense&offset=-4")))
      .toMatchObject({ kind: "all", limit: CHANGESET_PAGE_SIZE, offset: 0 });
  });

  it("omits the filters that are empty", () => {
    expect(writeChangesetFilters({ q: "needle", repository: "", status: "", reviewer: "" }, new URLSearchParams()).toString())
      .toBe("q=needle&limit=20&offset=0");
  });

  it("keeps the page size and starts the list again when a filter changes", () => {
    expect(writeChangesetFilters({ kind: "changeset", status: "merged" }, new URLSearchParams("limit=10&offset=30")).toString())
      .toBe("kind=changeset&status=merged&limit=10&offset=0");
  });

  it("keeps the offset when the page changes", () => {
    expect(writeChangesetFilters({ limit: 20, offset: 40 }, new URLSearchParams("limit=20&offset=0")).toString())
      .toBe("limit=20&offset=40");
  });
});

it("sends qualifiers separately from text, validates enum values and uses the final repeated value", () => {
  expect(changesetQueryFilters('baseline kind:pr repo:"team/repo" reviewer:me author:alex status:bad sort:created-asc author:bob'))
    .toEqual({ q: "baseline", kind: "pr", repository: "team/repo", reviewer: "me", author: "bob", sort: "created-asc", status: undefined });
});
