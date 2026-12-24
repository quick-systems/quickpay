import assert from "node:assert/strict";
import { access, readdir } from "node:fs/promises";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";

const setupLinks = await loadModule("src/lib/setup-links.js", {}, { URLSearchParams });
const nav = await loadModule("src/components/dash/nav/items.js", { "@/lib/setup-links": setupLinks }, { Intl, Math, JSON, URL });

const plain = (value) => JSON.parse(JSON.stringify(value));
const hrefs = (groups) => plain(groups.flatMap((group) => group.items.map((item) => item.href)));
const bar = (groups) => plain(nav.barItems(groups).map((item) => item.href));
const active = (pathname) => hrefs([{ items: nav.NAV_GROUPS.flatMap((group) => group.items).filter((item) => nav.isActive(item, pathname)) }]);

test("the owner sees every page, grouped, and every page exists", async () => {
  const groups = nav.navGroups();
  assert.deepEqual(plain(groups.map((group) => [group.label, group.items.map((item) => item.label)])), [
    [null, ["Overview"]],
    ["Money", ["Sales", "Customers", "Payouts"]],
    ["Selling", ["Discord servers", "Websites", "Tips", "Affiliates"]],
    ["Account", ["Team", "Developers", "Plan and usage", "Account"]],
  ]);
  for (const href of hrefs(groups)) await access(new URL(`../src/app${href}/page.js`, import.meta.url));
  // A new section of the dashboard needs a place in the navigation, or a page it belongs to.
  const sections = (await readdir(new URL("../src/app/dash", import.meta.url), { withFileTypes: true })).filter((entry) => entry.isDirectory());
  for (const { name } of sections) assert.equal(active(`/dash/${name}`).length, 1, `/dash/${name} has no place in the navigation`);
});

test("a team member sees only the pages their role allows, and no empty groups", () => {
  const member = (permissions) => nav.navGroups({ own: false, permissions });
  assert.deepEqual(hrefs(member([])), ["/dash", "/dash/team"]);
  assert.deepEqual(plain(member([]).map((group) => group.key)), ["overview", "account"]);
  assert.equal(member([]).at(-1).items[0].label, "Your teams");
  assert.deepEqual(hrefs(member(["sales.view", "customers.view", "affiliates.view"])), ["/dash", "/dash/sales", "/dash/customers", "/dash/affiliates", "/dash/team"]);
  assert.deepEqual(hrefs(member(["sales.view", "websites.manage"])), ["/dash", "/dash/sales", "/dash/websites", "/dash/team"]);
});

test("the phone's bar holds four pages, and fills up with what a member may open", () => {
  assert.deepEqual(bar(nav.navGroups()), ["/dash", "/dash/sales", "/dash/guilds", "/dash/payouts"]);
  const member = nav.navGroups({ own: false, permissions: ["sales.view", "customers.view", "affiliates.view"] });
  assert.deepEqual(bar(member), ["/dash", "/dash/sales", "/dash/customers", "/dash/affiliates"]);
  assert.deepEqual(bar(nav.navGroups({ own: false, permissions: [] })), ["/dash", "/dash/team"]);
});

test("one page is marked at a time, on its own pages and the ones below it", () => {
  assert.deepEqual(active("/dash"), ["/dash"]);
  assert.deepEqual(active("/dash/guilds"), ["/dash/guilds"]);
  assert.deepEqual(active("/dash/guilds/123/welcome"), ["/dash/guilds"]);
  assert.deepEqual(active("/dash/websites/web_1/webhooks"), ["/dash/websites"]);
  assert.deepEqual(active("/dash/exports"), ["/dash/sales"]);
  assert.deepEqual(active("/dash/usage"), ["/dash/usage"]);
  assert.deepEqual(active("/dash/salesman"), []);
  assert.deepEqual(active(null), []);
});
