import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

import { loadModule } from "./helpers.mjs";

const pure = { Intl, Math, JSON, URL };
const i18n = await loadModule("src/lib/i18n.js", {}, pure);
const siteLang = await loadModule("src/lib/site-lang.js", {}, pure);

const AREA_FILES = ["common", "home", "overview", "websites", "guild", "guild-products", "subscriptions", "sales", "account", "affiliates", "tips", "editors", "setup", "team", "customers", "developers"];
const areas = {};
for (const name of AREA_FILES) areas[name] = (await loadModule(`src/content/i18n/pl/${name}.js`, {})).default;
const api = (await loadModule("src/content/i18n/pl/api.js", {})).default;
const index = await loadModule(
  "src/content/i18n/pl/index.js",
  Object.fromEntries([...AREA_FILES.map((name) => [`./${name}.js`, { default: areas[name] }]), ["./api.js", { default: api }]])
);
const pl = i18n.createT("pl", index.PL_MESSAGES, index.PL_API);
const en = i18n.createT("en");

const NBSP = /[  ]/g;
const plain = (text) => String(text).replace(NBSP, " ");
const placeholders = (text) => [...new Set(String(text).match(/\{\w+\}/g) ?? [])].sort();

// What the server-side language functions read from one request.
const serverModules = ({ cookie = null, ...sent }) => {
  const list = new Map([["x-vercel-ip-country", sent.country], ["accept-language", sent.acceptLanguage]]);
  return {
    "next/headers": {
      cookies: async () => ({ get: (name) => (name === i18n.LANG_COOKIE && cookie ? { value: cookie } : undefined) }),
      headers: async () => ({ get: (name) => list.get(name) ?? null }),
    },
    "@/content/i18n": { loadDashMessages: async () => ({ messages: null, api: null }) },
    "@/content/site": { loadSiteMessages: async () => ({}) },
  };
};

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(new URL(`../${dir}`, import.meta.url), { withFileTypes: true })) {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) out.push(...(await walk(path)));
    else if (path.endsWith(".js")) out.push(path);
  }
  return out;
}

function readArgs(source, open) {
  const args = [];
  let depth = 0;
  let start = open + 1;
  for (let i = open + 1; i < source.length; i++) {
    const char = source[i];
    if (char === '"' || char === "'" || char === "`") {
      for (i++; i < source.length && source[i] !== char; i++) {
        if (source[i] === "\\") i++;
        else if (char === "`" && source[i] === "$" && source[i + 1] === "{") {
          let nested = 0;
          for (i += 2; i < source.length; i++) {
            if (source[i] === "{") nested++;
            else if (source[i] === "}" && nested-- === 0) break;
          }
        }
      }
    } else if ("([{".includes(char)) depth++;
    else if (")]}".includes(char)) {
      if (depth === 0) {
        args.push(source.slice(start, i).trim());
        return args.filter(Boolean);
      }
      depth--;
    } else if (char === "," && depth === 0) {
      args.push(source.slice(start, i).trim());
      start = i + 1;
    }
  }
  return args;
}

const LITERAL = /^("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\$]|\\.)*`)$/s;
const literal = (arg) => (arg && LITERAL.test(arg) ? vm.runInNewContext(arg) : null);

async function collectKeys() {
  const files = [...(await walk("src/app")), ...(await walk("src/components")), ...(await walk("src/lib"))];
  const keys = new Map();
  const plurals = new Map();
  const problems = [];
  for (const file of files) {
    const source = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
    // A dashboard component may also be handed its t by the page, so every file there is read.
    const dash = /^src\/(app|components)\/dash\//.test(file);
    if ((!dash && !/\b(useT|getT|getBilingualT)\(|\bmsg\(|englishT\b/.test(source)) || file === "src/components/i18n/I18nProvider.js") continue;
    const add = (map, key, extra) => {
      if (!map.has(key)) map.set(key, { files: new Set(), extra });
      map.get(key).files.add(file);
    };
    for (const match of source.matchAll(/(?<![\w$.])(t|t\.n|t\.api|msg)\(/g)) {
      const args = readArgs(source, match.index + match[0].length - 1);
      const line = source.slice(0, match.index).split("\n").length;
      if (match[1] === "t" || match[1] === "msg") {
        const key = literal(args[0]);
        if (key !== null) add(keys, key);
        else if (/^`/.test(args[0] ?? "") || /^["']/.test(args[0] ?? "")) problems.push(`${file}:${line} ${match[1]}() needs one plain string, got ${args[0]}`);
      } else if (match[1] === "t.n") {
        const one = literal(args[1]);
        const other = literal(args[2]);
        if (one === null || other === null) problems.push(`${file}:${line} t.n() needs plain singular and plural strings`);
        else add(plurals, one, other);
      } else if (args[1] !== undefined) {
        const fallback = literal(args[1]);
        if (fallback === null) problems.push(`${file}:${line} t.api() fallback must be a plain string`);
        else add(keys, fallback);
      }
    }
  }
  return { keys, plurals, problems };
}

const used = await collectKeys();

test("a page in English and Polish picks between the two from the cookie, then the country, then the browser", () => {
  assert.equal(siteLang.pickBilingualLang({ cookie: "en", country: "PL", acceptLanguage: "pl-PL,pl;q=0.9" }), "en");
  assert.equal(siteLang.pickBilingualLang({ cookie: "pl", country: "US", acceptLanguage: "en-US" }), "pl");
  // The docs and the sign in page are not written in German: a visitor who picked it reads them in English, wherever they are.
  assert.equal(siteLang.pickBilingualLang({ cookie: "de", country: "PL", acceptLanguage: "pl-PL" }), "en");
  assert.equal(siteLang.pickBilingualLang({ cookie: "ja", country: "PL" }), "en");
  assert.equal(siteLang.pickBilingualLang({ cookie: "PL", country: "DE" }), "pl", "the case of a saved code does not matter");
  for (const cookie of ["xx", "", "pl-PL", undefined, null]) {
    assert.equal(siteLang.pickBilingualLang({ cookie, country: "PL" }), "pl", String(cookie));
    assert.equal(siteLang.pickBilingualLang({ cookie, country: "DE", acceptLanguage: "en-GB,en;q=0.9" }), "en", String(cookie));
  }
  assert.equal(siteLang.pickBilingualLang({ country: "pl" }), "pl");
  assert.equal(siteLang.pickBilingualLang({ country: "DE" }), "en");
  assert.equal(siteLang.pickBilingualLang({ country: "DE", acceptLanguage: "pl-PL,pl;q=0.9,en-US;q=0.8,en;q=0.7" }), "pl");
  assert.equal(siteLang.pickBilingualLang({ acceptLanguage: "en-US,en;q=0.9,pl;q=0.8" }), "en");
  assert.equal(siteLang.pickBilingualLang({ acceptLanguage: "de-DE,de;q=0.9,pl;q=0.7" }), "pl");
  assert.equal(siteLang.pickBilingualLang({ acceptLanguage: "de-DE,en;q=0.8,pl;q=0.7" }), "en");
  assert.equal(siteLang.pickBilingualLang({ acceptLanguage: "en;q=0.5,pl;q=0.9" }), "pl");
  assert.equal(siteLang.pickBilingualLang({ acceptLanguage: "pl;q=0,en;q=0.1" }), "en");
  assert.equal(siteLang.pickBilingualLang({ acceptLanguage: "de-DE,fr" }), "en");
  assert.equal(siteLang.pickBilingualLang({ acceptLanguage: "*" }), "en");
  assert.equal(siteLang.pickBilingualLang({}), "en");
  assert.equal(siteLang.pickBilingualLang(), "en");
});

test("the dashboard speaks the same 19 languages as the public site and picks one the same way", async () => {
  assert.deepEqual([...i18n.LANGS], [...siteLang.SITE_LANGS]);
  assert.equal(i18n.LANGS.length, 19);
  const server = await loadModule("src/lib/i18n-server.js", serverModules({ cookie: "de" }));
  assert.equal(await server.getLang(), "de");
  assert.equal(await server.getBilingualLang(), "en", "a page without German reads in English");
  assert.equal(await (await loadModule("src/lib/i18n-server.js", serverModules({ country: "PL" }))).getLang(), "pl");
  assert.equal(await (await loadModule("src/lib/i18n-server.js", serverModules({ acceptLanguage: "sv-SE,en;q=0.5" }))).getLang(), "sv");
  assert.equal(await (await loadModule("src/lib/i18n-server.js", serverModules({}))).getLang(), "en");
});

test("money, numbers, dates and relative times follow pl-PL in Polish and stay as before in English", () => {
  assert.equal(en.money(1234.5, "PLN"), "1234.50 zł");
  assert.equal(en.money(9.99, "USD"), "$9.99");
  assert.equal(plain(pl.money(1234.5, "PLN")), "1234,50 zł");
  assert.equal(plain(pl.money(12345.5, "PLN")), "12 345,50 zł");
  assert.equal(plain(pl.money(9.99, "EUR")), "9,99 €");
  assert.equal(plain(pl.money(9.99, "USD")), "9,99 USD");
  assert.equal(plain(pl.money(1500, "JPY")), "1500 JPY");
  assert.equal(plain(pl.number(1234567.891, { maximumFractionDigits: 2 })), "1 234 567,89");
  assert.equal(pl.percent(1.5), "1,5%");
  assert.equal(en.percent(1.5), "1.5%");
  const day = "2026-03-05T12:00:00Z";
  assert.equal(pl.date(day, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }), "5 marca 2026");
  assert.equal(en.date(day, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }), "5 March 2026");
  assert.equal(en.date(day, { dateStyle: "medium", timeZone: "UTC" }, "en-US"), "Mar 5, 2026");
  const now = Date.parse(day);
  assert.equal(pl.relative(now - 5 * 60_000, now), "5 minut temu");
  assert.equal(pl.relative(now - 86_400_000, now), "wczoraj");
  assert.equal(pl.relative(now - 10_000, now), pl("just now"));
  assert.equal(en.relative(now - 5 * 60_000, now), "5 minutes ago");
  assert.equal(en.relative(now - 10_000, now), "just now");
});

test("plurals use the Polish forms and placeholders fill in", () => {
  const forms = { one: "{count} sprzedaż", few: "{count} sprzedaże", many: "{count} sprzedaży" };
  const t = i18n.createT("pl", { "{count} sale": forms, "Hello {name}": "Cześć {name}" });
  assert.deepEqual([1, 2, 4, 5, 12, 22, 25, 0].map((count) => t.n(count, "{count} sale", "{count} sales")), [
    "1 sprzedaż", "2 sprzedaże", "4 sprzedaże", "5 sprzedaży", "12 sprzedaży", "22 sprzedaże", "25 sprzedaży", "0 sprzedaży",
  ]);
  assert.equal(en.n(1, "{count} sale", "{count} sales"), "1 sale");
  assert.equal(en.n(3, "{count} sale", "{count} sales"), "3 sales");
  assert.equal(t("Hello {name}", { name: "Ola" }), "Cześć Ola");
  const gendered = i18n.createT("pl", { Active: "Aktywny", "subscription::Active": "Aktywna" });
  assert.equal(gendered("Active"), "Aktywny");
  assert.equal(gendered("subscription::Active"), "Aktywna");
  assert.equal(gendered("goal::Active"), "Active");
  assert.equal(en("subscription::Active"), "Active");
  assert.equal(en.n(2, "codes::{count} item", "codes::{count} items"), "2 items");
  assert.equal(t("Missing {name}", { name: "x" }), "Missing x");
  const rich = t("Hello {name}", { name: { type: "b", props: {} } });
  assert.equal(typeof rich, "object");
});

test("server messages translate exactly or by pattern, and unknown ones stay in English", () => {
  const t = i18n.createT("pl", { "Role duration": "Czas trwania roli" }, {
    "Not signed in": "Nie jesteś zalogowany",
    "{label} must be a whole number from {min} to {max}": "{label} musi być liczbą całkowitą od {min} do {max}",
  });
  assert.equal(t.api("Not signed in"), "Nie jesteś zalogowany");
  assert.equal(t.api("Role duration must be a whole number from 1 to 3650"), "Czas trwania roli musi być liczbą całkowitą od 1 do 3650");
  assert.equal(t.api("Something new"), "Something new");
  assert.equal(t.api("", "Role duration"), "Czas trwania roli");
  assert.equal(t.api(undefined, "Role duration"), "Czas trwania roli");
  assert.equal(en.api("Not signed in", "x"), "Not signed in");
  assert.equal(en.api(null, "Try again"), "Try again");
});

test("every dashboard text used in code has a Polish translation with the same placeholders", () => {
  assert.deepEqual(used.problems, []);
  assert.ok(used.keys.size > 50, `only ${used.keys.size} texts found`);
  const missing = [];
  for (const [key, { files }] of used.keys) {
    const text = index.PL_MESSAGES[key];
    if (typeof text !== "string" || !text.trim()) missing.push(`${JSON.stringify(key)} (${[...files].join(", ")})`);
    else assert.deepEqual(placeholders(text), placeholders(key), `placeholders differ for ${JSON.stringify(key)}`);
  }
  for (const [one, { files, extra: other }] of used.plurals) {
    const entry = index.PL_MESSAGES[one];
    if (!entry || typeof entry !== "object") {
      missing.push(`plural ${JSON.stringify(one)} (${[...files].join(", ")})`);
      continue;
    }
    for (const form of ["one", "few", "many"]) {
      assert.equal(typeof entry[form], "string", `${JSON.stringify(one)} needs the "${form}" form`);
      const expected = placeholders(`${one} ${other}`).filter((name) => name !== "{count}");
      assert.deepEqual(placeholders(entry[form]).filter((name) => name !== "{count}"), expected, `placeholders differ in ${JSON.stringify(one)}.${form}`);
    }
  }
  assert.deepEqual(missing, [], `missing in Polish:\n${missing.join("\n")}`);
});

test("each Polish text is defined once per meaning and nothing is left unused", () => {
  const seen = new Map();
  const conflicts = [];
  for (const [area, entries] of Object.entries(areas)) {
    for (const [key, value] of Object.entries(entries)) {
      const previous = seen.get(key);
      if (previous && JSON.stringify(previous.value) !== JSON.stringify(value)) conflicts.push(`${JSON.stringify(key)}: ${previous.area} and ${area} disagree`);
      seen.set(key, { area, value });
    }
  }
  assert.deepEqual(conflicts, []);
  const stale = [...seen.keys()].filter((key) => !used.keys.has(key) && !used.plurals.has(key));
  assert.deepEqual(stale, [], `not used anywhere:\n${stale.join("\n")}`);
});

test("Polish copy keeps the house style", () => {
  const all = [...Object.values(index.PL_MESSAGES), ...Object.values(index.PL_API)].flatMap((value) => (typeof value === "string" ? [value] : Object.values(value)));
  for (const text of all) {
    assert.ok(!text.includes("—"), `em dash in ${JSON.stringify(text)}`);
    assert.ok(!/\b(Pan|Pani|Państwo|Państwa|Państwu)\b/.test(text), `formal address in ${JSON.stringify(text)}`);
  }
});
