import { afterEach, expect, it, vi } from "vitest";
import { getEnabledProviders } from "./providers";

const github = { id: "github", login_url: "/auth/github/login" };
const workforce = { id: "oidc:workforce", label: "Workforce SSO", login_url: "/auth/oidc/workforce/login" };

afterEach(() => vi.unstubAllGlobals());

it("discovers standard and additional OIDC providers in response order", async () => {
  const fetchMock = vi.fn().mockResolvedValue(Response.json({ providers: [github, workforce] }));
  vi.stubGlobal("fetch", fetchMock);
  const { signal } = new AbortController();

  await expect(getEnabledProviders(signal)).resolves.toEqual([
    { id: github.id, loginUrl: github.login_url },
    { id: workforce.id, label: workforce.label, loginUrl: workforce.login_url },
  ]);
  expect(fetchMock).toHaveBeenCalledWith("/auth/providers", { signal });
});

it.each(["//example.com/auth/oidc/workforce/login", "/auth/oidc/another-provider/login"])(
  "rejects an additional OIDC provider with a mismatched login URL (%s)",
  async (login_url) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ providers: [{ ...workforce, login_url }] })));

    await expect(getEnabledProviders(new AbortController().signal)).rejects.toThrow("Invalid OIDC provider");
  },
);
