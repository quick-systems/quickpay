import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

const { LOCALES, htmlLang } = await loadModule("src/lib/locales.js", {}, { Intl });
const OTHER_LANGS = [...LOCALES].map((locale) => locale.code).filter((code) => code !== "en" && code !== "pl");

const AREA_FILES = (await readdir(new URL("src/content/i18n/pl/", root))).filter((name) => name !== "index.js");
const polish = {};
for (const name of AREA_FILES) Object.assign(polish, (await loadModule(`src/content/i18n/pl/${name}`, {})).default);

// The files the homepage, its navigation, footer, pricing, cookie notice, toasts and popups render text from.
const homeDir = (await readdir(new URL("src/components/home/", root))).map((name) => `src/components/home/${name}`);
const SITE_FILES = [
  "src/app/page.js",
  ...homeDir,
  "src/components/PricingPlans.js",
  "src/components/StatsStrip.js",
  "src/components/GetStartedButton.js",
  "src/components/PlanCurrencySwitch.js",
  "src/components/CookieConsent.js",
  "src/components/ToastContext.js",
  "src/components/PopupContext.js",
  "src/lib/plan-view.js",
  "src/lib/payment-methods.js",
];
const siteText = (await Promise.all(SITE_FILES.map(read))).join("\n");
// The texts those files pass to t(), msg(), t.n() (both forms) and t.api() (its fallback).
const STRING = String.raw`"((?:[^"\\\n]|\\.)*)"`;
const CALL = new RegExp(String.raw`(?<![\w$.])(t|msg|t\.n|t\.api)\(\s*(?:[^,()]+?,\s*)?` + STRING + String.raw`(?:\s*,\s*` + STRING + ")?", "g");
const used = new Set();
for (const match of siteText.matchAll(CALL)) {
  const [, fn, first, second] = match;
  for (const text of fn === "t.n" ? [first, second] : [first]) if (text !== undefined) used.add(JSON.parse(`"${text}"`));
}
// Every text the homepage shows in Polish must exist in the other 17 languages too.
const SITE_KEYS = Object.keys(polish).filter((key) => used.has(key));

const dictionaries = {};
for (const lang of OTHER_LANGS) dictionaries[lang] = (await loadModule(`src/content/site/${lang}.js`, {})).default;

const placeholders = (text) => [...new Set(String(text).match(/\{\w+\}/g) ?? [])].sort();

test("the site's message loader covers exactly the 17 languages beyond English and Polish", async () => {
  const index = await read("src/content/site/index.js");
  const loaded = [...index.matchAll(/^ {2}(\w+): \(\) => import\("\.\/(\w+)\.js"\),$/gm)];
  assert.deepEqual(loaded.map((match) => match[1]), OTHER_LANGS);
  for (const match of loaded) assert.equal(match[1], match[2]);
});

test("every language has every homepage text, and nothing else", () => {
  assert.ok(SITE_KEYS.length > 300, `found ${SITE_KEYS.length} homepage texts`);
  for (const lang of OTHER_LANGS) {
    const keys = Object.keys(dictionaries[lang]);
    assert.deepEqual(SITE_KEYS.filter((key) => !keys.includes(key)), [], `${lang} is missing texts`);
    assert.deepEqual(keys.filter((key) => !(key in polish)), [], `${lang} has texts the site does not use`);
  }
});

test("translations keep their placeholders, give each language its plural forms, and use no dashes", () => {
  for (const lang of OTHER_LANGS) {
    const categories = new Intl.PluralRules(htmlLang(lang)).resolvedOptions().pluralCategories;
    for (const [key, value] of Object.entries(dictionaries[lang])) {
      const where = `${lang} ${JSON.stringify(key)}`;
      const plural = typeof polish[key] === "object";
      assert.equal(typeof value === "object", plural, `${where} must ${plural ? "" : "not "}be a plural`);
      const forms = plural ? Object.entries(value) : [["text", value]];
      if (plural) for (const category of categories) assert.ok(category in value, `${where} needs its "${category}" form`);
      const expected = placeholders(plural ? Object.values(polish[key]).join(" ") : key);
      for (const [form, text] of forms) {
        assert.equal(typeof text, "string", `${where} ${form}`);
        assert.ok(text.trim(), `${where} ${form} is empty`);
        assert.deepEqual(placeholders(text), expected, `${where} ${form} placeholders`);
        assert.doesNotMatch(text, /[\u2013\u2014]/, `${where} ${form} uses a dash`);
        assert.doesNotMatch(text, /^\w+::/, `${where} ${form} shows its context prefix`);
      }
    }
  }
});
