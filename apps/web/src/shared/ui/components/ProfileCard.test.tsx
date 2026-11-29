import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProfileCard, ProfileHovercard } from "./ProfileCard";

const profile = {
  name: "Alice",
  status: { emoji: "🎯", text: "Focusing" },
  bio: "Works on build tooling",
  metaItems: [{ icon: "org" as const, text: "Member of ", linkText: "Platform", href: "/orgs/platform" }],
};

function setup() {
  render(<><ProfileHovercard profile={profile} ariaLabel="Profile for Alice">
    <button type="button">Alice</button>
  </ProfileHovercard><button type="button">Outside</button></>);
  return screen.getByRole("button", { name: "Alice" });
}

function advance(ms: number) {
  act(() => vi.advanceTimersByTime(ms));
}

afterEach(() => vi.useRealTimers());

describe("ProfileCard", () => {
  it("renders status, avatar, identity, bio and metadata with accessible links", () => {
    const { container } = render(<ProfileCard {...profile} avatarUrl="/alice.png" handle="@alice" metaItems={[
      { icon: "location", text: "Hangzhou" },
      { icon: <span>Custom icon</span>, text: "Available" },
      ...profile.metaItems,
      { text: "Unknown ", linkText: "destination", href: "data:text/plain,example" },
    ]} />);
    expect(screen.getByText("Focusing")).toBeVisible();
    expect(screen.getByText("🎯")).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelector("img")).toHaveStyle({ width: "48px", height: "48px" });
    expect(screen.getByText("Alice")).toBeVisible();
    expect(screen.getByText("@alice")).toBeVisible();
    expect(screen.getByText(profile.bio)).toBeVisible();
    expect(within(screen.getByRole("list")).getAllByRole("listitem")).toHaveLength(4);
    expect(screen.getByText("Hangzhou")).toBeVisible();
    expect(screen.getByText("Custom icon").parentElement).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("link", { name: "Platform" })).toHaveAttribute("href", "/orgs/platform");
    expect(screen.getByText("Unknown destination")).toBeVisible();
    expect(screen.queryByRole("link", { name: "destination" })).not.toBeInTheDocument();
  });
});

describe("ProfileHovercard", () => {
  it("delays hover open and close and stays open on pointer transfer into the panel", () => {
    vi.useFakeTimers();
    const trigger = setup();
    fireEvent.mouseEnter(trigger);
    advance(149);
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
    advance(1);
    const region = screen.getByRole("region", { name: "Profile for Alice" });
    fireEvent.mouseLeave(trigger);
    advance(100);
    fireEvent.mouseEnter(region);
    advance(180);
    expect(region).toBeVisible();
    fireEvent.mouseLeave(region);
    advance(179);
    expect(region).toBeVisible();
    advance(1);
    expect(region).not.toBeInTheDocument();
  });

  it("opens on focus, stays open while tabbing into links and restores focus on Escape", () => {
    const trigger = setup();
    act(() => trigger.focus());
    const link = screen.getByRole("link", { name: "Platform" });
    act(() => link.focus());
    expect(link).toHaveFocus();
    fireEvent.keyDown(link, { key: "Escape" });
    expect(trigger).toHaveFocus();
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
  });

  it("closes immediately when focus leaves the container", () => {
    const trigger = setup();
    act(() => trigger.focus());
    expect(screen.getByRole("region")).toBeVisible();
    act(() => screen.getByRole("button", { name: "Outside" }).focus());
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
  });

  it("dismisses a hover-only card on Escape and supports a name-only fallback", () => {
    vi.useFakeTimers();
    render(<ProfileHovercard name="Bob"><button type="button">Show Bob</button></ProfileHovercard>);
    fireEvent.mouseEnter(screen.getByRole("button", { name: "Show Bob" }));
    advance(150);
    expect(within(screen.getByRole("region", { name: "Bob" })).getByText("Bob")).toBeVisible();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
  });
});
