import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import "../../locales";
import { ForgotPasswordPage } from "./ForgotPasswordPage";

it("validates email and simulates a reset without contacting the backend", async () => {
  const user = userEvent.setup();
  const fetch = vi.spyOn(globalThis, "fetch");
  try {
    render(
      <MemoryRouter initialEntries={["/forgot-password?return=%2F%2Fexample.invalid"]}>
        <ForgotPasswordPage />
      </MemoryRouter>,
    );
    const email = screen.getByRole("textbox", { name: "Email address" });
    const submit = screen.getByRole("button", { name: "Simulate sending reset email" });
    expect(screen.getByRole("link", { name: "Back to sign in" })).toHaveAttribute("href", "/login");

    await user.click(submit);
    expect(email).toHaveAccessibleDescription("Email is required.");
    await user.type(email, "not-an-email");
    await user.click(submit);
    expect(email).toHaveAccessibleDescription("Invalid email format.");

    await user.clear(email);
    await user.type(email, "person@example.com");
    await user.click(submit);
    expect(screen.getByRole("button", { name: "Simulating…" })).toBeDisabled();
    expect(await screen.findByRole("status")).toHaveTextContent("Reset email simulated. No email was sent.");
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    fetch.mockRestore();
  }
});
