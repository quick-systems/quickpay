import { msg } from "@/lib/i18n";
import { setupHref } from "@/lib/setup-links";

// The dashboard's pages in the order the sidebar and the phone's More menu show them. `need` is the team permission a
// page needs, `owner` pages are only for the account's owner, and `match` names other addresses that belong to a page.
export const NAV_GROUPS = [
  { key: "overview", label: null, items: [{ href: "/dash", label: msg("Overview"), icon: "overview" }] },
  {
    key: "money",
    label: msg("Money"),
    items: [
      { href: "/dash/sales", label: msg("Sales"), icon: "sales", need: "sales.view", match: ["/dash/exports"] },
      { href: "/dash/customers", label: msg("Customers"), icon: "customers", need: "customers.view" },
      { href: "/dash/payouts", label: msg("Payouts"), icon: "payouts", owner: true },
    ],
  },
  {
    key: "selling",
    label: msg("Selling"),
    items: [
      { href: "/dash/guilds", label: msg("Discord servers"), short: msg("Servers"), icon: "guilds", owner: true },
      { href: "/dash/websites", label: msg("Websites"), icon: "websites", need: "websites.manage" },
      { href: "/dash/tips", label: msg("Tips"), icon: "tips", owner: true },
      { href: "/dash/affiliates", label: msg("Affiliates"), icon: "affiliates", need: "affiliates.view" },
    ],
  },
  {
    key: "account",
    label: msg("Account"),
    items: [
      { href: "/dash/team", label: msg("Team"), memberLabel: msg("Your teams"), icon: "team" },
      { href: "/dash/developers", label: msg("Developers"), icon: "developers", owner: true },
      { href: "/dash/usage", label: msg("Plan and usage"), icon: "usage", owner: true },
      { href: "/dash/account", label: msg("Account"), icon: "account", owner: true },
    ],
  },
];

// What the phone's bar holds next to More. A team member who may not open some of them gets the next pages they may.
const BAR = ["/dash", "/dash/sales", "/dash/guilds", "/dash/payouts"];

export const CREATE = [
  { href: setupHref("/dash/websites", "page"), label: msg("Product page"), hint: msg("A link and QR code, no website needed") },
  { href: setupHref("/dash/websites", "embed"), label: msg("Checkout button"), hint: msg("One snippet for your own site") },
  { href: setupHref("/dash/tips", "tips"), label: msg("Tips and a goal"), hint: msg("Pay what you want, with stream alerts") },
  { href: setupHref("/dash/affiliates", "affiliate"), label: msg("Affiliate"), hint: msg("A partner link and code") },
];

export const OWN = { own: true, permissions: null };

const allowed = (workspace) => (item) => (workspace.own ? true : !item.owner && (!item.need || workspace.permissions.includes(item.need)));

/** The groups someone may open in the workspace they are in; a group with nothing left in it is dropped. */
export function navGroups(workspace = OWN) {
  return NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter(allowed(workspace)).map((item) => (!workspace.own && item.memberLabel ? { ...item, label: item.memberLabel } : item)),
  })).filter((group) => group.items.length > 0);
}

export function barItems(groups) {
  const all = groups.flatMap((group) => group.items);
  const first = BAR.map((href) => all.find((item) => item.href === href)).filter(Boolean);
  return [...first, ...all.filter((item) => !first.includes(item))].slice(0, 4);
}

export function isActive(item, pathname) {
  if (!pathname) return false;
  if (pathname === item.href) return true;
  if (item.href !== "/dash" && pathname.startsWith(`${item.href}/`)) return true;
  return (item.match ?? []).some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}
