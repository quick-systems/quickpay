import assert from "node:assert/strict";
import { access, readFile, readdir } from "node:fs/promises";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";

const root = new URL("../", import.meta.url);
const BLOCKS = new Set(["p", "note", "code", "steps", "list", "table", "h"]);

async function docs() {
  return (await both()).en;
}

// The English docs and their Polish twin, built from the same plan settings.
async function both() {
  const plans = await loadModule("src/lib/plans.js", {}, { process: { env: {} } });
  const en = (await loadModule("src/content/docs.js", { "@/lib/plans": plans })).DOCS;
  const pl = (await loadModule("src/content/docs-pl.js", { "@/lib/plans": plans }, { Intl })).DOCS_PL;
  return { en, pl };
}

const text = (article) =>
  [article.title, article.summary, ...article.blocks.flatMap((b) => [b.text, ...(b.items ?? []), ...(b.head ?? []), ...(b.rows ?? []).flat()])]
    .filter(Boolean)
    .join("\n");

test("every docs page has a unique address and well formed blocks, in both languages", async () => {
  for (const list of Object.values(await both())) {
  const slugs = list.map((article) => article.slug);
  assert.equal(new Set(slugs).size, slugs.length, "slugs must be unique");
  for (const article of list) {
    assert.match(article.slug, /^[a-z0-9-]+$/, article.slug);
    assert.ok(article.section && article.title && article.summary, article.slug);
    for (const block of article.blocks) {
      assert.ok(BLOCKS.has(block.type), `${article.slug}: unknown block ${block.type}`);
      if (block.type === "list" || block.type === "steps") assert.ok(block.items.length > 0, article.slug);
      if (block.type === "table") {
        for (const row of block.rows) assert.equal(row.length, block.head.length, `${article.slug}: ${row[0]}`);
      }
      const backticks = (text({ title: "", summary: "", blocks: [block] }).match(/`/g) ?? []).length;
      if (block.type !== "code") assert.equal(backticks % 2, 0, `${article.slug}: unbalanced backticks`);
    }
  }
  }
});

test("the docs name every bot command, currency and language buyers can get, in both languages", async () => {
  for (const list of Object.values(await both())) {
  const all = list.map(text).join("\n");
  const commands = text(list.find((article) => article.slug === "bot-commands"));
  const botIndex = new URL("../quickpay-bot/src/index.js", root);
  let names = ["buy", "purchases", "help", "dashboard"];
  try {
    await access(botIndex);
    names = [...(await readFile(botIndex, "utf8")).matchAll(/\.setName\("([a-z-]+)"\)/g)].map((m) => m[1]).filter((name) => name !== "code");
  } catch {
    // the bot repository is not checked out next to this one
  }
  for (const name of names) assert.ok(commands.includes(`/${name}`), `/${name} is not documented`);
  assert.ok(commands.includes("`/buy [code]`"));

  const { CURRENCY_CODES } = await import("../src/lib/currencies.js");
  for (const code of CURRENCY_CODES) assert.ok(all.includes(code), `${code} is not documented`);
  const { LOCALES } = await loadModule("src/lib/locales.js", {}, { Intl });
  for (const locale of LOCALES) assert.ok(all.includes(locale.label), `${locale.label} is not documented`);
  }
});

test("the Polish docs have the same articles, in the same order, with the same blocks and code", async () => {
  const { en, pl } = await both();
  assert.deepEqual([...pl.map((article) => article.slug)], [...en.map((article) => article.slug)]);
  const sections = new Map();
  en.forEach((article, i) => {
    const twin = pl[i];
    if (!sections.has(article.section)) sections.set(article.section, twin.section);
    assert.equal(twin.section, sections.get(article.section), `${article.slug}: one Polish name per section`);
    assert.notEqual(twin.title, article.title, `${article.slug}: title is translated`);
    assert.equal(twin.blocks.length, article.blocks.length, `${article.slug}: block count`);
    article.blocks.forEach((block, j) => {
      const other = twin.blocks[j];
      const at = `${article.slug} block ${j}`;
      assert.equal(other.type, block.type, at);
      for (const key of ["items", "rows", "head"]) assert.equal(other[key]?.length, block[key]?.length, `${at} ${key}`);
      if (block.type === "code") assert.equal(other.text, block.text, `${at}: code is not translated`);
    });
  });
  assert.equal(new Set(sections.values()).size, sections.size, "Polish section names are distinct");
});

test("the docs and their chrome use plain hyphens, and every /docs# link opens an article", async () => {
  for (const [lang, list] of Object.entries(await both())) {
    const slugs = new Set(list.map((article) => article.slug));
    for (const article of list) {
      const all = `${article.section}\n${text(article)}`;
      assert.doesNotMatch(all, /[\u2012-\u2015]/, `${lang} ${article.slug}: en or em dash`);
      for (const [, slug] of all.matchAll(/\/docs#([a-z0-9-]+)/g)) assert.ok(slugs.has(slug), `${lang} ${article.slug} links to #${slug}`);
    }
  }
  const { DOCS_UI } = await loadModule("src/lib/docs-lang.js", {}, { Intl });
  assert.deepEqual(Object.keys(DOCS_UI.pl).sort(), Object.keys(DOCS_UI.en).sort());
  for (const value of Object.values(DOCS_UI).flatMap(Object.values)) assert.doesNotMatch(value, /[\u2012-\u2015]/, value);
  for (const path of ["src/content/docs.js", "src/content/docs-pl.js", "src/content/seller-guide.js", "src/content/seller-guide-pl.js", "src/lib/docs-lang.js", "src/app/docs/page.js", "src/components/docs/DocsShell.js"]) {
    assert.doesNotMatch(await readFile(new URL(path, root), "utf8"), /[\u2012-\u2015]/, path);
  }
});

test("the docs language comes from ?lang=, then the visitor's language, and the address keeps it", async () => {
  const { pickDocsLang, docsHref } = await loadModule("src/lib/docs-lang.js", {}, { Intl });
  assert.equal(pickDocsLang("pl", "en"), "pl");
  assert.equal(pickDocsLang("en", "pl"), "en");
  assert.equal(pickDocsLang(" PL ", "en"), "pl");
  assert.equal(pickDocsLang(["pl", "en"], "en"), "pl");
  assert.equal(pickDocsLang("de", "pl"), "pl", "an unknown ?lang= falls back to the visitor");
  assert.equal(pickDocsLang(undefined, "pl"), "pl");
  assert.equal(pickDocsLang(undefined, "xx"), "en");
  assert.equal(pickDocsLang(), "en");
  assert.equal(docsHref("pl"), "/docs?lang=pl");
  assert.equal(docsHref("en"), "/docs?lang=en");

  const page = await readFile(new URL("src/app/docs/page.js", root), "utf8");
  assert.match(page, /Promise\.all\(\[searchParams, getBilingualLang\(\)\]\)/);
  assert.match(page, /export async function generateMetadata/);
  assert.match(page, /pageAlternates\("\/docs", \{ lang \}\)/, "canonical and hreflang follow the same rule as the landing pages");
  assert.match(page, /docs=\{lang === "pl" \? DOCS_PL : DOCS\}/);
  assert.doesNotMatch(page, /force-static/, "the docs follow the visitor's language, so they render per request");
  const shell = await readFile(new URL("src/components/docs/DocsShell.js", root), "utf8");
  assert.match(shell, /<div lang=\{lang\} className="min-h-screen">/);
  assert.match(shell, /<LanguagePicker value=\{lang\} onChange=\{pickLanguage\} langs=\{BILINGUAL_LANGS\} label=\{ui\.language\}/);
  assert.doesNotMatch(shell, /"(Search docs|Back to site|Previous|Next)"|>(Previous|Next|Menu|Close)</, "the shell's own words come from DOCS_UI");
});

async function sourceFiles(dir) {
  const out = [];
  for (const entry of await readdir(new URL(dir, root), { withFileTypes: true })) {
    const path = `${dir}${entry.name}`;
    if (entry.isDirectory()) out.push(...(await sourceFiles(`${path}/`)));
    else if (/\.(m?js)$/.test(entry.name)) out.push(path);
  }
  return out;
}

test(".env.example documents every variable the app reads, and nothing it does not", async () => {
  const files = [...(await sourceFiles("src/")), ...(await sourceFiles("scripts/")), "prisma.config.mjs", "next.config.mjs"];
  const used = new Set();
  for (const file of files) {
    const source = await readFile(new URL(file, root), "utf8");
    for (const match of source.matchAll(/env(?:\?)?\.([A-Z][A-Z0-9_]+)|env\[["']([A-Z][A-Z0-9_]+)["']\]/g)) used.add(match[1] ?? match[2]);
    for (const match of source.matchAll(/"((?:GITHUB_OAUTH|THEME_TOKEN)_[A-Z_]+)"/g)) used.add(match[1]);
  }
  used.delete("NODE_ENV");
  used.delete("PGHOST");
  // The verification samples on /webhooks read the seller's own secret on the seller's server; quickpay never does.
  used.delete("QUICKPAY_WEBHOOK_SECRET");

  const example = await readFile(new URL(".env.example", root), "utf8");
  const documented = new Set([...example.matchAll(/^([A-Z][A-Z0-9_]+)=/gm)].map((m) => m[1]));
  assert.ok(example.includes("PGHOST"), "PGHOST is mentioned in .env.example");
  for (const name of used) assert.ok(documented.has(name), `${name} is read by the app but missing from .env.example`);
  for (const name of documented) assert.ok(used.has(name), `${name} is in .env.example but nothing reads it`);
});

test("the proxy hands /docs?lang= to the root layout, so the first HTML carries the docs' <html lang>", async () => {
  const seen = [];
  const NextResponse = {
    next: (init) => {
      seen.push(init?.request?.headers);
      return { kind: "next" };
    },
    json: (body, init) => ({ kind: "json", status: init?.status, body }),
    redirect: (url) => ({ kind: "redirect", url: String(url) }),
  };
  const { proxy, config } = await loadModule("src/proxy.js", { "next/server": { NextResponse } }, { URL, Headers });
  const { PAGE_LANG_HEADER } = await loadModule("src/lib/page-lang.js", {});
  assert.ok(config.matcher.includes("/docs"));
  const visit = (query, sent = {}, cookie = null) => {
    const url = new URL(`https://quickpay.example/docs${query}`);
    const cookies = { has: () => false, get: (name) => (name === "qp_lang" && cookie ? { value: cookie } : undefined) };
    const result = proxy({ method: "GET", url: url.toString(), nextUrl: url, headers: new Headers(sent), cookies });
    if (result.kind === "redirect") return result.url;
    assert.equal(result.kind, "next", "the docs need no session");
    return seen.at(-1).get(PAGE_LANG_HEADER);
  };
  assert.equal(visit("?lang=pl"), "pl");
  assert.equal(visit("?lang=EN"), "en");
  assert.equal(visit(""), "en");
  assert.equal(visit("", { "x-vercel-ip-country": "PL" }), "https://quickpay.example/docs?lang=pl", "plain /docs is always English");
  assert.equal(visit("", {}, "de"), "en", "the docs have no German, whatever the rest of the site speaks");
  assert.equal(visit("?lang=de", {}, "pl"), "https://quickpay.example/docs?lang=pl");
  assert.equal(visit("", { [PAGE_LANG_HEADER]: "pl" }), "en", "a client cannot set the header itself");

  const server = await readFile(new URL("src/lib/i18n-server.js", root), "utf8");
  assert.match(server, /return normaliseSiteLang\(list\.get\(PAGE_LANG_HEADER\)\) \?\? normaliseSiteLang\(list\.get\(DASH_LANG_HEADER\)\);/);
});
