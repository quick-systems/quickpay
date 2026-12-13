import assert from "node:assert/strict";
import { access, readFile, readdir } from "node:fs/promises";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";

const root = new URL("../", import.meta.url);
const BLOCKS = new Set(["p", "note", "code", "steps", "list", "table", "h"]);

async function docs() {
  const plans = await loadModule("src/lib/plans.js", {}, { process: { env: {} } });
  return (await loadModule("src/content/docs.js", { "@/lib/plans": plans })).DOCS;
}

const text = (article) =>
  [article.title, article.summary, ...article.blocks.flatMap((b) => [b.text, ...(b.items ?? []), ...(b.head ?? []), ...(b.rows ?? []).flat()])]
    .filter(Boolean)
    .join("\n");

test("every docs page has a unique address and well formed blocks", async () => {
  const list = await docs();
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
});

test("the docs name every bot command, currency and language buyers can get", async () => {
  const all = (await docs()).map(text).join("\n");
  const commands = text((await docs()).find((article) => article.slug === "bot-commands"));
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

  const example = await readFile(new URL(".env.example", root), "utf8");
  const documented = new Set([...example.matchAll(/^([A-Z][A-Z0-9_]+)=/gm)].map((m) => m[1]));
  assert.ok(example.includes("PGHOST"), "PGHOST is mentioned in .env.example");
  for (const name of used) assert.ok(documented.has(name), `${name} is read by the app but missing from .env.example`);
  for (const name of documented) assert.ok(used.has(name), `${name} is in .env.example but nothing reads it`);
});
