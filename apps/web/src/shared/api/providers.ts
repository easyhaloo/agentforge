const loginURLs = {
  google: "/auth/google/login",
  github: "/auth/github/login",
  oidc: "/auth/oidc/login",
} as const;

export type SSOProviderID = keyof typeof loginURLs;

export type StandardSSOProvider = {
  id: SSOProviderID;
  loginUrl: (typeof loginURLs)[SSOProviderID];
};

export type ExtraOIDCProvider = {
  id: `oidc:${string}`;
  label: string;
  loginUrl: `/auth/oidc/${string}/login`;
};

export type SSOProvider = StandardSSOProvider | ExtraOIDCProvider;

export async function getEnabledProviders(signal: AbortSignal): Promise<SSOProvider[]> {
  const response = await fetch("/auth/providers", { signal });
  if (!response.ok) throw new Error("Failed to fetch SSO providers");

  const result: unknown = await response.json();
  if (!result || typeof result !== "object" || !("providers" in result) || !Array.isArray(result.providers)) {
    throw new Error("Invalid SSO provider list");
  }

  const seen = new Set<string>();
  return result.providers.map((entry: unknown) => {
    if (!entry || typeof entry !== "object" || !("id" in entry) || !("login_url" in entry)) {
      throw new Error("Invalid SSO provider");
    }
    const { id, login_url } = entry;
    if (typeof id !== "string" || seen.has(id)) throw new Error("Invalid SSO provider");
    seen.add(id);
    if (id === "google" || id === "github" || id === "oidc") {
      const loginUrl = loginURLs[id];
      if (login_url !== loginUrl) throw new Error("Invalid SSO provider");
      return { id, loginUrl };
    }

    const slug = /^oidc:([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(id)?.[1];
    if (!slug || id !== `oidc:${slug}` || !("label" in entry) || typeof entry.label !== "string" || !entry.label.trim()) {
      throw new Error("Invalid OIDC provider");
    }
    const loginUrl = `/auth/oidc/${slug}/login` as const;
    if (login_url !== loginUrl) throw new Error("Invalid OIDC provider");
    return { id: `oidc:${slug}`, label: entry.label.trim(), loginUrl };
  });
}
