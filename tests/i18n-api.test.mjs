import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

import { loadModule } from "./helpers.mjs";

const pure = { Intl, Math, JSON, URL };
const i18n = await loadModule("src/lib/i18n.js", {}, pure);

const indexSource = await readFile(new URL("../src/content/i18n/pl/index.js", import.meta.url), "utf8");
const parts = {};
for (const [, file] of indexSource.matchAll(/^import \w+ from "\.\/([\w-]+)\.js";$/gm)) {
  parts[`./${file}.js`] = { default: (await loadModule(`src/content/i18n/pl/${file}.js`, {})).default };
}
const index = await loadModule("src/content/i18n/pl/index.js", parts);
const api = parts["./api.js"].default;
const pl = i18n.createT("pl", index.PL_MESSAGES, index.PL_API);

// The public REST API (v1) answers developers' programs, in English, never the dashboard.
const SKIPPED_ROUTES = /^src\/app\/api\/(bot|webhooks|cron|admin|auth|checkout-session|checkout-button|health|overlay|v1)(\/|$)/;

const LIBS = [
  "affiliates", "website-name", "tip-input", "theme-store", "role-subscriptions", "product-pages", "product-input",
  "goal-progress", "discounts", "button-input", "rate-limit", "role-subscription-manage", "legal", "origin",
  "checkout-theme", "bot-theme", "overlay-settings",
].map((name) => `src/lib/${name}.js`);

const BUILDERS = ["src/lib/roles.js", "src/lib/refunds.js"];

const placeholders = (text) => [...new Set(String(text).match(/\{\w+\}/g) ?? [])].sort();

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(new URL(`../${dir}`, import.meta.url), { withFileTypes: true })) {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) out.push(...(await walk(path)));
    else if (path.endsWith(".js")) out.push(path);
  }
  return out;
}

function skipString(source, i) {
  const quote = source[i];
  for (i++; i < source.length && source[i] !== quote; i++) {
    if (source[i] === "\\") i++;
    else if (quote === "`" && source[i] === "$" && source[i + 1] === "{") i = skipBraces(source, i + 1);
  }
  return i;
}

function skipBraces(source, open) {
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    const char = source[i];
    if (char === '"' || char === "'" || char === "`") i = skipString(source, i);
    else if (char === "{") depth++;
    else if (char === "}" && --depth === 0) return i;
  }
  return source.length;
}

function readExpression(source, start) {
  let depth = 0;
  for (let i = start; i < source.length; i++) {
    const char = source[i];
    if (char === '"' || char === "'" || char === "`") i = skipString(source, i);
    else if ("([{".includes(char)) depth++;
    else if (")]}".includes(char)) {
      if (depth === 0) return source.slice(start, i).trim();
      depth--;
    } else if ((char === "," || char === ";") && depth === 0) return source.slice(start, i).trim();
  }
  return source.slice(start).trim();
}

function samples(literal) {
  if (literal[0] !== "`") return [vm.runInNewContext(literal)];
  const first = [""];
  const last = [""];
  for (let i = 1; i < literal.length - 1; i++) {
    if (literal[i] === "\\") {
      first[0] += literal[++i];
      last[0] += literal[i];
    } else if (literal[i] === "$" && literal[i + 1] === "{") {
      const end = skipBraces(literal, i + 1);
      const branches = literalsIn(literal.slice(i + 2, end)).map((text) => vm.runInNewContext(text));
      first[0] += branches.length ? branches[0] : "7";
      last[0] += branches.length ? branches.at(-1) : "7";
      i = end;
    } else {
      first[0] += literal[i];
      last[0] += literal[i];
    }
  }
  return [...new Set([first[0], last[0]])];
}

const STRING = /^("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`)$/s;
const CONSTANT = /^[A-Z][A-Z0-9_]*$/;

function literalsIn(expression) {
  const found = [];
  for (let i = 0; i < expression.length; i++) {
    if (!'"`'.includes(expression[i])) continue;
    const end = skipString(expression, i);
    found.push(expression.slice(i, end + 1));
    i = end;
  }
  return found;
}

function messagesOf(expression, source) {
  if (!expression) return [];
  if (STRING.test(expression)) return samples(expression).filter((text) => !/^#[0-9a-f]+$/i.test(text));
  if (CONSTANT.test(expression)) {
    const match = source.match(new RegExp(`const ${expression} =\\s*("(?:[^"\\\\\\n]|\\\\.)*"|\`(?:[^\`\\\\]|\\\\.)*\`)`));
    return match ? samples(match[1]) : [];
  }
  return literalsIn(expression).flatMap(samples).filter((text) => /^[A-Z@]/.test(text) && text.includes(" "));
}

async function collect() {
  const found = new Map();
  const add = (file, texts) => {
    for (const text of texts) {
      if (!found.has(text)) found.set(text, new Set());
      found.get(text).add(file);
    }
  };
  const routes = (await walk("src/app/api")).filter((file) => file.endsWith("/route.js") && !SKIPPED_ROUTES.test(file));
  for (const file of [...routes, "src/proxy.js", ...LIBS, ...BUILDERS]) {
    const source = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
    for (const match of source.matchAll(/(?<![\w$.])fail\(/g)) add(file, messagesOf(readExpression(source, match.index + 5), source));
    for (const match of source.matchAll(/error: true,/g)) {
      const end = skipBraces(source, source.lastIndexOf("{", match.index));
      const object = source.slice(match.index, end);
      const message = object.match(/\bmessage: /);
      if (message) add(file, messagesOf(readExpression(object, message.index + message[0].length), source));
    }
    for (const match of source.matchAll(/\berror: (?!true|false)/g)) add(file, messagesOf(readExpression(source, match.index + match[0].length), source));
    if (LIBS.includes(file)) {
      for (const match of source.matchAll(/\bmessage: /g)) add(file, messagesOf(readExpression(source, match.index + match[0].length), source));
    }
    if (BUILDERS.includes(file)) {
      for (const match of source.matchAll(/\breturn (?=["`])/g)) add(file, messagesOf(readExpression(source, match.index + match[0].length), source));
    }
  }
  const handover = await loadModule("src/lib/handover-subscriptions.js", {
    "@/lib/prisma": { prisma: {} },
    "@/lib/role-subscriptions": { BILLING_STATUSES: [] },
  }, pure);
  add("src/lib/handover-subscriptions.js", [1, 3].map((count) => handover.subscriptionsStayMessage(count)));
  return found;
}

const messages = await collect();

test("every message the dashboard API sends has a Polish translation", () => {
  assert.ok(messages.size > 150, `only ${messages.size} messages found, the scan is broken`);
  for (const must of ["Not signed in", "Cross-site request blocked", "Accept the current terms to continue.", "Too many requests"]) {
    assert.ok(messages.has(must), `the scan missed ${JSON.stringify(must)}`);
  }
  const untranslated = [...messages]
    .filter(([text]) => pl.api(text) === text)
    .map(([text, files]) => `${JSON.stringify(text)} (${[...files].join(", ")})`);
  assert.deepEqual(untranslated, [], `untranslated server messages:\n${untranslated.join("\n")}`);
});

test("server message patterns keep their placeholders and house style", () => {
  for (const [key, value] of Object.entries(api)) {
    assert.equal(typeof value, "string", key);
    assert.ok(value.trim(), key);
    assert.deepEqual(placeholders(value), placeholders(key), `placeholders differ for ${JSON.stringify(key)}`);
    assert.ok(!value.includes("—"), `em dash in ${JSON.stringify(value)}`);
    assert.ok(!/\b(Pan|Pani|Państwo|Państwa|Państwu)\b/.test(value), `formal address in ${JSON.stringify(value)}`);
  }
});

test("interpolated messages translate their labels and keep the values", () => {
  assert.equal(pl.api("Role duration must be a whole number between 1 and 3650"), "Czas trwania roli musi być liczbą całkowitą od 1 do 3650");
  assert.equal(pl.api("Monthly price in JPY must be a whole number"), "Cena miesięczna w JPY musi być liczbą całkowitą");
  assert.equal(pl.api("The minimum must be at least 2.00 PLN"), "Minimalna kwota musi wynosić co najmniej 2.00 PLN");
  assert.equal(pl.api("The name can be at most 60 characters"), "Nazwa może mieć najwyżej 60 znaków");
  assert.equal(pl.api("Type delete kotelek to confirm"), "Wpisz delete kotelek, aby potwierdzić");
  assert.equal(pl.api("Your endpoint responded with 500"), "Twój serwer odpowiedział kodem 500");
  const handover = [...messages.keys()].filter((text) => text.includes("renewing on the current Stripe account"));
  assert.equal(handover.length, 2);
  assert.ok(handover.every((text) => pl.api(text).includes(text.split(" ")[0])));
  assert.equal(pl.api("A Stripe error nobody planned for"), "A Stripe error nobody planned for");
});
