import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");
const { LOCALE_CODES = null, LOCALES, htmlLang } = await loadModule("src/lib/locales.js", {}, { Intl, Math, JSON, URL });
const CODES = LOCALE_CODES ?? LOCALES.map((locale) => locale.code);
// English is the source text and Polish has its own area files, so 17 folders are left.
const LANGS = [...CODES].filter((code) => code !== "en" && code !== "pl");

const pl = async (name) => (await loadModule(`src/content/i18n/pl/${name}.js`, {})).default;
const areaNames = (await readdir(new URL("src/content/i18n/pl", root)))
  .map((file) => file.replace(/\.js$/, ""))
  .filter((name) => !["index", "home", "api"].includes(name));
// What a folder has to hold: every dashboard text and every server message Polish has. The words of the public site
// (pl/home.js) are in content/site for these languages.
const polish = {
  messages: Object.assign({}, ...(await Promise.all(areaNames.map(pl)))),
  api: await pl("api"),
};
const polishHome = await pl("home");

const placeholders = (text) => [...new Set(String(text).match(/\{\w+\}/g) ?? [])].sort();
const dictionaries = {};
for (const lang of LANGS) {
  dictionaries[lang] = {
    messages: (await loadModule(`src/content/i18n/${lang}/messages.js`, {})).default,
    api: (await loadModule(`src/content/i18n/${lang}/api.js`, {})).default,
  };
}

// Everything wrong with one dictionary next to the Polish one, as readable lines.
function problems(lang, source, dictionary) {
  const found = [];
  const keys = Object.keys(dictionary);
  if (!keys.length) return found;
  const categories = new Intl.PluralRules(htmlLang(lang)).resolvedOptions().pluralCategories;
  for (const key of Object.keys(source)) if (!(key in dictionary)) found.push(`missing ${JSON.stringify(key)}`);
  for (const [key, value] of Object.entries(dictionary)) {
    const name = JSON.stringify(key);
    if (!(key in source)) {
      found.push(`unknown ${name}`);
      continue;
    }
    const plural = typeof source[key] === "object";
    if ((typeof value === "object") !== plural) {
      found.push(`${name} must ${plural ? "" : "not "}have plural forms`);
      continue;
    }
    const forms = plural ? Object.entries(value) : [["text", value]];
    if (plural) for (const category of categories) if (!(category in value)) found.push(`${name} needs the "${category}" form`);
    // The number itself may be left out of a plural form ("one day"), every other placeholder has to stay.
    const required = (text) => placeholders(text).filter((item) => !plural || item !== "{count}");
    const expected = required(plural ? `${key} ${Object.values(source[key]).join(" ")}` : key).join();
    for (const [form, text] of forms) {
      if (typeof text !== "string" || !text.trim()) {
        found.push(`${name} ${form} is empty`);
        continue;
      }
      if (required(text).join() !== expected) found.push(`${name} ${form} has other placeholders`);
      if (text.includes("\u2014")) found.push(`${name} ${form} uses an em dash`);
      if (/^[a-z][\w-]*::/.test(text)) found.push(`${name} ${form} shows its context prefix`);
    }
  }
  return found;
}

test("there is a folder for each of the 17 languages and the loader knows them all", async () => {
  assert.equal(LANGS.length, 17);
  const source = await read("src/content/i18n/index.js");
  const loaded = [...source.matchAll(/^ {2}(\w+): \(\) => import\("\.\/(\w+)\/index\.js"\),$/gm)];
  assert.deepEqual(loaded.map((match) => match[1]).sort(), ["pl", ...LANGS].sort());
  for (const match of loaded) assert.equal(match[1], match[2]);
  for (const lang of LANGS) {
    const index = await loadModule(`src/content/i18n/${lang}/index.js`, {
      "./messages.js": { default: dictionaries[lang].messages },
      "./api.js": { default: dictionaries[lang].api },
    });
    assert.equal(index.MESSAGES, dictionaries[lang].messages, lang);
    assert.equal(index.API, dictionaries[lang].api, lang);
  }
});

test("a language that is written has every dashboard text and server message, with its placeholders and plural forms", () => {
  assert.ok(Object.keys(polish.messages).length > 1000, "the Polish areas hold the dashboard's texts");
  for (const lang of LANGS) {
    for (const part of ["messages", "api"]) {
      const found = problems(lang, polish[part], dictionaries[lang][part]);
      assert.deepEqual(found, [], `${lang}/${part}.js:\n${found.slice(0, 40).join("\n")}`);
    }
  }
});

test("the check itself finds a missing text, a lost placeholder, a missing plural form and an em dash", () => {
  const source = { Save: "Zapisz", "Hello {name}": "Cześć {name}", "{count} sale": { one: "{count} sprzedaż", few: "{count} sprzedaże", many: "{count} sprzedaży" } };
  const forms = { one: "{count} prodej", few: "{count} prodeje", many: "{count} prodeje", other: "{count} prodejů" };
  assert.deepEqual(problems("cs", source, {}), [], "an empty file waits for its words");
  assert.deepEqual(problems("cs", source, { Save: "Uložit", "Hello {name}": "Ahoj {name}", "{count} sale": forms }), []);
  const broken = problems("cs", source, { "Hello {name}": "Ahoj \u2014 {jmeno}", "{count} sale": { ...forms, few: undefined }, Extra: "Navíc" }).join("\n");
  for (const part of ['missing "Save"', '"Hello {name}" text has other placeholders', "uses an em dash", '"{count} sale" few is empty', 'unknown "Extra"']) assert.ok(broken.includes(part), part);
  const { few, ...without } = forms;
  assert.ok(few && problems("cs", { "{count} sale": source["{count} sale"] }, { "{count} sale": without }).some((line) => line.includes('needs the "few" form')));
});

// Some words are shared with the public site and written only there. A dashboard screen may use one only if the 17
// languages have it, or it would stay English.
test("a dashboard text that is written with the public site's words is there in all 17 languages", async () => {
  const site = {};
  for (const lang of LANGS) site[lang] = (await loadModule(`src/content/site/${lang}.js`, {})).default;
  const walk = async (dir) => {
    const files = [];
    for (const entry of await readdir(new URL(dir, root), { withFileTypes: true })) {
      if (entry.isDirectory()) files.push(...(await walk(`${dir}/${entry.name}`)));
      else if (entry.name.endsWith(".js")) files.push(`${dir}/${entry.name}`);
    }
    return files;
  };
  const files = [...(await walk("src/app/dash")), ...(await walk("src/components/dash")), ...(await walk("src/components/ui")), ...(await walk("src/components/personalise"))];
  const sources = (await Promise.all(files.map(read))).join("\n");
  const homeOnly = Object.keys(polishHome).filter((key) => !(key in polish.messages) && sources.includes(`(${JSON.stringify(key)}`));
  const missing = homeOnly.filter((key) => LANGS.some((lang) => !(key in site[lang])));
  assert.deepEqual(missing, [], "add these to the Polish area of the screen that shows them");
});
