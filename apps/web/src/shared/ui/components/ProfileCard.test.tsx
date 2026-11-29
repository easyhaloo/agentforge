import "@testing-library/jest-dom/vitest";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProfileCard } from "./ProfileCard";

const profile = {
  name: "Alice",
  status: { emoji: "🎯", text: "Focusing" },
  bio: "Works on build tooling",
  metaItems: [{ icon: "org" as const, text: "Member of ", linkText: "Platform", href: "/orgs/platform" }],
};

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
