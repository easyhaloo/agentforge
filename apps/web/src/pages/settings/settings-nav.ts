import { type OcticonName } from "../../shared/ui/components/Octicon";

/**
 * The settings navigation.
 *
 * The labels are translation keys rather than sentences so that the settings pages never carry a
 * hardcoded English string. `architecture/i18n-keys.test.ts` resolves every key listed here.
 */

export type SettingsNavItem = {
  to: string;
  labelKey: string;
  icon: OcticonName;
};

export type SettingsNavGroup = {
  titleKey: string;
  items: SettingsNavItem[];
};

/** The personal settings, listed above the grouped ones. */
export const settingsNavItems: SettingsNavItem[] = [
  { to: "/settings/profile", labelKey: "nav.profile", icon: "person" },
  { to: "/settings/account", labelKey: "nav.account", icon: "gear" },
  { to: "/settings/appearance", labelKey: "nav.appearance", icon: "paintbrush" },
  { to: "/settings/notifications", labelKey: "nav.notifications", icon: "bell" },
  { to: "/settings/organizations", labelKey: "nav.organizations", icon: "organization" },
];

/** The grouped settings. */
export const settingsNavGroups: SettingsNavGroup[] = [
  {
    titleKey: "nav.groupAccess",
    items: [
      { to: "/settings/authentication", labelKey: "nav.authentication", icon: "lock" },
      { to: "/settings/sessions", labelKey: "nav.sessions", icon: "broadcast" },
      { to: "/settings/keys", labelKey: "nav.keys", icon: "key" },
    ],
  },
  {
    titleKey: "nav.groupCode",
    items: [
      { to: "/settings/saved-replies", labelKey: "nav.savedReplies", icon: "bookmark" },
      { to: "/settings/agents", labelKey: "nav.agents", icon: "agent" },
    ],
  },
];
