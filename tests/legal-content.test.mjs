import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { legalContent } from "./legal-helpers.mjs";

const content = await legalContent();
const MARKER = "OWNER CONFIRMATION REQUIRED";
const host = (value) => JSON.parse(JSON.stringify(value));

const shape = (body) => Array.from(body, (item) => (Array.isArray(item) ? `list:${item.length}` : "p"));
const strings = (value) => (Array.isArray(value) ? value.flatMap(strings) : typeof value === "string" ? [value] : value && typeof value === "object" ? Object.values(value).flatMap(strings) : []);

test("every document exists in Polish and English with the same sections in the same shape", () => {
  assert.deepEqual(host(content.LANGUAGES), ["pl", "en"]);
  assert.equal(content.DEFAULT_LANGUAGE, "pl");
  assert.deepEqual(host(content.DOCUMENT_IDS), ["privacy", "terms", "seller_terms", "cookies", "dpa"]);
  for (const id of content.DOCUMENT_IDS) {
    const pl = content.legalDocument(id, "pl");
    const en = content.legalDocument(id, "en");
    assert.ok(pl.title && en.title && pl.summary && en.summary, id);
    assert.notEqual(pl.title, en.title, id);
    assert.deepEqual(host(pl.sections.map((s) => s.id)), host(en.sections.map((s) => s.id)), id);
    assert.equal(new Set(pl.sections.map((s) => s.id)).size, pl.sections.length, id);
    pl.sections.forEach((section, index) => {
      assert.ok(section.heading && en.sections[index].heading, `${id}.${section.id}`);
      assert.deepEqual(shape(section.body), shape(en.sections[index].body), `${id}.${section.id}`);
    });
  }
});

test("every document carries a version, a date and the DRAFT status", () => {
  for (const id of content.DOCUMENT_IDS) {
    const doc = content.DOCUMENTS[id];
    assert.match(doc.version, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(doc.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(doc.status, "DRAFT");
    assert.equal(content.currentVersion(id), doc.version);
  }
  assert.deepEqual(host(content.ACCEPTANCE_DOCUMENTS), ["terms", "seller_terms", "dpa"]);
});

test("no unresolved placeholder is left except the literal owner marker, and no dashes", () => {
  for (const lang of content.LANGUAGES) {
    const text = strings(content.legalText(lang)).join("\n");
    assert.doesNotMatch(text, /\[[^\]]*\]/, lang);
    assert.doesNotMatch(text, /TODO|TBD|XXX|DO USTALENIA|lorem|\{\{|\}\}|<[A-Z_]+>/i, lang);
    assert.doesNotMatch(text, /[\u2013\u2014]/, lang);
    assert.ok(text.split(MARKER).length > 10, lang);
    for (const line of text.split("\n").filter((value) => value.includes("CONFIRMATION"))) {
      assert.ok(line.includes(`${MARKER}:`), line);
    }
  }
  const pl = strings(content.legalText("pl")).join("\n");
  const en = strings(content.legalText("en")).join("\n");
  assert.equal(pl.split(MARKER).length, en.split(MARKER).length);
});

test("the owner facts are stated and nothing pretends to be a company or claims compliance", () => {
  for (const lang of content.LANGUAGES) {
    const text = strings(content.legalText(lang)).join("\n");
    assert.match(text, /Karolina Kotecka/);
    assert.match(text, /ul\. Szparagowa 1, 91-211 Łódź/);
    assert.match(text, /\+48 692 137 420/);
    assert.match(text, /business@kotelek\.dev/);
    assert.doesNotMatch(text, /xKotelek/);
    assert.doesNotMatch(text, /NIP:\s*\d|REGON:\s*\d|KRS:\s*\d/);
    assert.doesNotMatch(text, /(sp\. z o\.o\.|S\.A\.|Ltd|LLC|GmbH|Inc\.)\s*\(?quick systems/i);
    assert.doesNotMatch(text, /(zgodn[ey] z RODO|GDPR[ -]compliant|compliant with (the )?GDPR)/i);
  }
});

test("v2 describes tombstone deletion and the retention facts from code, not a hard delete", () => {
  const pl = strings(content.legalDocument("terms", "pl")).join("\n");
  const en = strings(content.legalDocument("terms", "en")).join("\n");
  assert.match(pl, /Historia sprzedaży, zamówień, zwrotów i sporów oraz zapisy akceptacji dokumentów nie są usuwane/);
  assert.match(en, /history of sales, orders, refunds and disputes and the acceptance records are not deleted/);
  const privacy = strings(content.legalDocument("privacy", "en")).join("\n");
  assert.match(privacy, /at most 30 days/);
  assert.match(privacy, /deleted 30 days after the link expires/);
  assert.match(privacy, /about 1 hour after the end of the limit window/);
  assert.match(privacy, /records of granted roles up to 30 days, notice records up to 7 days/);
  assert.doesNotMatch(privacy, /4 days/);
  const seller = strings(content.legalDocument("seller_terms", "en")).join("\n");
  assert.match(seller, /merchant of record/);
  assert.match(seller, /holds deliveries that have not been made yet/);
  assert.match(seller, /lost by the Seller is treated like a refund/);
  assert.match(seller, /won by the Seller reverses nothing/);
});

test("the cookie policy lists the real cookies, storage keys and third parties", () => {
  const polish = strings(content.legalDocument("cookies", "pl")).join("\n");
  assert.ok(polish.includes("qs_github_oauth"));
  const text = strings(content.legalDocument("cookies", "en")).join("\n");
  for (const name of [
    "qs_github_oauth",
    "next-auth.session-token",
    "__Host-next-auth.csrf-token",
    "qp_admin",
    "qs_admin",
    "qp-cookie-consent",
    "qs-cookie-consent",
    "qp-cookie-choice",
    "qs-cookie-choice",
    "qp-migration-notice-dismissed",
    "Vercel Analytics",
    "fonts.googleapis.com",
    "mc-heads.net",
    "js.stripe.com",
  ]) {
    assert.ok(text.includes(name), name);
  }
});

test("the language switch falls back to Polish and unknown slugs are rejected", () => {
  assert.equal(content.normaliseLanguage("en"), "en");
  assert.equal(content.normaliseLanguage(["en", "pl"]), "en");
  assert.equal(content.normaliseLanguage("de"), "pl");
  assert.equal(content.normaliseLanguage(undefined), "pl");
  assert.equal(content.documentIdForSlug("seller-terms"), "seller_terms");
  assert.equal(content.documentIdForSlug("seller_terms"), null);
  assert.equal(content.legalDocument("nope", "pl"), null);
  assert.equal(content.legalDocument("privacy", "fr").lang, "pl");
});

test("quickpay and quickshop ship the same legal content", async () => {
  for (const file of ["index.js", "pl.js", "en.js"]) {
    const here = await readFile(new URL(`../src/content/legal-v2/${file}`, import.meta.url), "utf8");
    const there = await readFile(new URL(`../../quickshop/src/content/legal-v2/${file}`, import.meta.url), "utf8");
    assert.equal(here, there, file);
  }
});
