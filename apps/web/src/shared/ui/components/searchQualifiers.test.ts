import { describe, expect, it } from "vitest";
import { parseSearchQuery, setSearchQualifier, toggleSearchQualifier } from "./searchQualifiers";

describe("search qualifiers", () => {
  it("parses repeated, case-insensitive keys and quoted values in order", () => {
    expect(parseSearchQuery('fix AUTHOR:octocat label:"needs review" author:hubot checkout')).toEqual({
      text: "fix checkout", qualifiers: { author: ["octocat", "hubot"], label: ["needs review"] },
    });
  });

  it("leaves unknown, empty unquoted and incomplete qualifiers in free text", () => {
    expect(parseSearchQuery('label:"demo is:closed" "author:unknown" is:open author: author:"unfinished is:closed', ["is", "author"])).toEqual({
      text: 'label:"demo is:closed" "author:unknown" author: author:"unfinished is:closed', qualifiers: { is: ["open"] },
    });
  });

  it("round-trips quotes, whitespace, empty strings and backslashes", () => {
    for (const value of ['back\\slash "quoted"', "a\nb", "", "space in value"]) {
      expect(parseSearchQuery(setSearchQualifier("fix", "label", value)).qualifiers.label).toEqual([value]);
    }
  });

  it("replaces the first instance in place, removes duplicates and preserves other tokens", () => {
    const original = 'fix IS:open label:"help wanted" more is:closed';
    expect(setSearchQualifier(original, "is", "closed")).toBe('fix is:closed label:"help wanted" more');
    expect(setSearchQualifier(original, "is", null)).toBe('fix label:"help wanted" more');
    expect(toggleSearchQualifier(original, "label", "help wanted")).toBe("fix IS:open more is:closed");
    expect(toggleSearchQualifier("fix", "label", "help wanted")).toBe('fix label:"help wanted"');
  });

  it("handles object property names as ordinary keys", () => {
    expect(parseSearchQuery("__proto__:alpha constructor:beta").qualifiers.__proto__).toEqual(["alpha"]);
    expect(parseSearchQuery("constructor:beta").qualifiers["constructor"]).toEqual(["beta"]);
  });
});
