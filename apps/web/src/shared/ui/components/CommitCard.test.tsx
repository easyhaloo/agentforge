import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { MemoryRouter } from "react-router-dom";
import { beforeAll, describe, expect, it, vi } from "vitest";
import i18n from "../../../locales";
import { formatDateTime } from "../../i18n/format";
import { CommitCard } from "./CommitCard";

const sha = "abcdef0123456789abcdef0123456789abcdef01";
const shortSha = sha.slice(0, 7);
const detailsHref = `/commits/${sha}`;
const authoredAt = "2026-11-29T10:00:00Z";
const authoredLabel = "authored on November 29";
const subject = "Preserve repository filters";

function renderCard(props: Partial<ComponentProps<typeof CommitCard>> = {}) {
  return render(
    <MemoryRouter>
      <CommitCard sha={sha} subject={subject} authors={[{ name: "Alice" }]}
        authoredLabel={authoredLabel} authoredAt={authoredAt} {...props} />
    </MemoryRouter>,
  );
}

beforeAll(async () => {
  await i18n.changeLanguage("en-US");
});

describe("CommitCard", () => {
  it("links the subject and expands and collapses the description", () => {
    const description = "Keep the selected author when opening a commit.";
    const showLabel = `Show description for ${shortSha}`;
    const hideLabel = `Hide description for ${shortSha}`;
    renderCard({ subjectHref: detailsHref, description, showDescriptionLabel: showLabel, hideDescriptionLabel: hideLabel });

    expect(screen.getByRole("link", { name: subject })).toHaveAttribute("href", detailsHref);
    const toggle = screen.getByRole("button", { name: showLabel, expanded: false });
    expect(screen.getByText(description)).not.toBeVisible();
    fireEvent.click(toggle);
    expect(screen.getByText(description)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: hideLabel, expanded: true }));
    expect(screen.getByText(description)).not.toBeVisible();
  });

  it("shows both authors and their compact avatars alongside the authored time", () => {
    renderCard({ authors: [
      { name: "Alice", avatarUrl: "/alice.png" },
      { name: "Bob", avatarUrl: "/bob.png" },
    ] });

    expect(screen.getByText("Alice").parentElement).toHaveTextContent("Alice and Bob");
    const avatars = screen.getAllByAltText("");
    expect(avatars).toHaveLength(2);
    expect(avatars[0]).toHaveAttribute("src", "/alice.png");
    expect(avatars[1]).toHaveAttribute("src", "/bob.png");
    for (const avatar of avatars) expect(avatar).toHaveStyle({ width: "16px", height: "16px" });
    expect(screen.getByText(authoredLabel)).toHaveAttribute("datetime", authoredAt);
  });

  it("opens the sole author’s profile and preserves filtering and the checks summary", async () => {
    const onAuthorClick = vi.fn();
    renderCard({
      authors: [{ name: "Alice", onClick: onAuthorClick, profile: { name: "Alice", bio: "Alice’s bio" } }],
      checksSummary: { label: "6 / 6", status: "passed" },
    });

    const trigger = screen.getByRole("button", { name: "Alice" });
    fireEvent.mouseEnter(trigger);
    const profile = await screen.findByRole("region", { name: "Profile details for Alice" });
    expect(within(profile).getByText("Alice’s bio")).toBeVisible();
    fireEvent.click(trigger);
    expect(onAuthorClick).toHaveBeenCalledTimes(1);
    expect(screen.getByText("6 / 6")).toBeVisible();
  });

  it("opens each author’s profile from both their name and their avatar", () => {
    vi.useFakeTimers();
    try {
      const onClick = vi.fn();
      renderCard({ authors: [
        { name: "Alice", profile: { name: "Alice", bio: "Alice’s bio" } },
        { name: "Bob", onClick, profile: { name: "Bob", bio: "Bob’s bio" } },
      ] });

      for (const name of ["Alice", "Bob"]) {
        const label = `Profile details for ${name}`;
        for (const trigger of [screen.getByRole("button", { name }), screen.getByRole("button", { name: label })]) {
          fireEvent.mouseEnter(trigger);
          act(() => vi.advanceTimersByTime(150));
          const profile = screen.getByRole("region", { name: label });
          expect(trigger).toHaveAttribute("aria-expanded", "true");
          expect(trigger).toHaveAttribute("aria-controls", profile.id);
          expect(within(profile).getByText(`${name}’s bio`)).toBeVisible();
          if (name === "Bob") fireEvent.click(trigger);
          fireEvent.keyDown(document.body, { key: "Escape" });
          expect(profile).not.toBeInTheDocument();
          expect(trigger).toHaveAttribute("aria-expanded", "false");
        }
      }
      expect(onClick).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("renders a plain Verified badge for boolean verification", () => {
    renderCard({ verified: true });

    expect(screen.getByText("Verified")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Verified" })).not.toBeInTheDocument();
  });

  it("opens and closes the signature details popover", () => {
    const summary = "The commit was signed by Alice.";
    const keyId = "ABCD1234EF567890";
    const verifiedAt = "2026-11-29T10:05:00Z";
    const learnMoreHref = "/help/signatures";
    renderCard({ verified: { label: "Verified", summary, keyId, verifiedAt, learnMoreHref, learnMoreLabel: "Learn more" } });

    const badge = screen.getByRole("button", { name: "Verified" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(badge);
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText(summary)).toBeVisible();
    expect(dialog.getByText(/key id/i)).toBeVisible();
    expect(dialog.getByText(keyId, { exact: false })).toBeVisible();
    expect(dialog.getByText(/verified on/i)).toBeVisible();
    expect(dialog.getByText(formatDateTime(verifiedAt))).toHaveAttribute("datetime", verifiedAt);
    expect(dialog.getByRole("link", { name: "Learn more" })).toHaveAttribute("href", learnMoreHref);
    fireEvent.click(dialog.getByRole("button", { name: i18n.t("common:actions.close") }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(badge).toHaveFocus();
  });

  it("renders lightweight SHA, copy and browse actions and copies the full SHA", () => {
    const onCopySha = vi.fn();
    const browseHref = `/tree/${sha}`;
    const compareHref = `/compare/${shortSha}...main`;
    renderCard({
      detailsHref,
      detailsTooltip: "View commit details",
      onCopySha,
      copyAriaLabel: "Copy full SHA",
      browseHref,
      browseAriaLabel: "Browse files",
      compareHref,
      compareLabel: "Compare to current",
    });

    const details = screen.getByRole("link", { name: shortSha });
    const copy = screen.getByRole("button", { name: "Copy full SHA" });
    const browse = screen.getByRole("link", { name: "Browse files" });
    expect(details).toHaveAttribute("href", detailsHref);
    expect(details).toHaveAccessibleDescription("View commit details");
    expect(browse).toHaveAttribute("href", browseHref);
    expect(screen.getByRole("link", { name: "Compare to current" })).toHaveAttribute("href", compareHref);
    for (const action of [details, copy, browse]) {
      expect(action).toHaveClass("af-commit-card__action");
    }
    expect(copy).toHaveClass("af-commit-card__icon-action");
    expect(browse).toHaveClass("af-commit-card__icon-action");
    expect(copy.querySelector('svg[aria-hidden="true"]')).toBeInTheDocument();
    expect(browse.querySelector('svg[aria-hidden="true"]')).toBeInTheDocument();
    fireEvent.click(copy);
    expect(onCopySha).toHaveBeenCalledExactlyOnceWith(sha);
  });
});
