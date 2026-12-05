import assert from "node:assert/strict";
import { test } from "node:test";

import { elements, legalContent, legalFlag, legalModule, loadJsx, render, texts } from "./legal-helpers.mjs";

const NOT_FOUND = "NEXT_NOT_FOUND";
const content = await legalContent();

async function pages(env, { userId = null, discordIds = ["123456789012345678"] } = {}) {
  const flag = await legalFlag(env);
  const prisma = {
    account: { findMany: async ({ where }) => (where.userId === userId ? discordIds.map((providerAccountId) => ({ providerAccountId })) : []) },
  };
  const navigation = {
    notFound: () => {
      throw new Error(NOT_FOUND);
    },
  };
  const globals = { process: { env } };
  const LegalDocument = await loadJsx("src/components/legal/LegalDocument.js", {
    "next/image": { default: function Image() {
      return null;
    } },
    "next/link": { default: function Link(props) {
      return { type: "a", props };
    } },
    "@/content/legal-v2": content,
    "@/lib/legal-flag": flag,
    "@/components/legal/CookieSettingsButton": { default: function CookieSettingsButton() {
      return { type: "button", props: { children: "cookie-settings" } };
    } },
  }, globals);
  const legalPages = await loadJsx("src/components/legal/legal-pages.js", {
    "next/navigation": navigation,
    "@/components/legal/LegalDocument": LegalDocument,
    "@/content/legal-v2": content,
    "@/lib/legal-flag": flag,
  }, globals);
  const LegalPage = function LegalPage(props) {
    return { type: "v1", props: { children: props.title } };
  };
  const base = { "@/components/legal/legal-pages": legalPages, "@/lib/legal-flag": flag };
  return {
    privacy: await loadJsx("src/app/privacy/page.js", { ...base, "@/components/LegalPage": { default: LegalPage }, "@/content/privacy": { privacy: [] } }, globals),
    terms: await loadJsx("src/app/terms/page.js", { ...base, "@/components/LegalPage": { default: LegalPage }, "@/content/terms": { terms: [] } }, globals),
    sellerTerms: await loadJsx("src/app/seller-terms/page.js", { ...base, "next/navigation": navigation }, globals),
    cookies: await loadJsx("src/app/cookies/page.js", { ...base, "next/navigation": navigation }, globals),
    dpa: await loadJsx("src/app/dpa/page.js", { ...base, "next/navigation": navigation }, globals),
    preview: await loadJsx("src/app/legal/preview/[doc]/page.js", {
      "next/navigation": navigation,
      "@/components/legal/LegalDocument": LegalDocument,
      "@/content/legal-v2": content,
      "@/lib/legal": await legalModule(prisma, env),
      "@/lib/legal-flag": flag,
      "@/lib/session": { getSession: async () => (userId ? { user: { id: userId } } : null) },
    }, globals),
  };
}

const query = (value = {}) => Promise.resolve(value);
const host = (value) => JSON.parse(JSON.stringify(value));
const hrefs = (nodes) => elements(nodes, "a").map((node) => node.props.href);

test("with the flag off /privacy and /terms keep the published v1 pages and the new routes do not exist", async () => {
  const p = await pages({});
  for (const [page, title] of [[p.privacy, "Privacy policy"], [p.terms, "Terms of service"]]) {
    const tree = await render(page.default({ searchParams: query({ lang: "en" }) }));
    assert.equal(tree[0].type, "v1");
    assert.equal(texts(tree), title);
  }
  assert.deepEqual(host(await p.privacy.generateMetadata({ searchParams: query() })), { title: "Privacy policy • quickpay" });
  assert.deepEqual(host(await p.terms.generateMetadata({ searchParams: query() })), { title: "Terms of service • quickpay" });
  for (const page of [p.sellerTerms, p.cookies, p.dpa]) {
    await assert.rejects(() => render(page.default({ searchParams: query() })), { message: NOT_FOUND });
    await assert.rejects(() => page.generateMetadata({ searchParams: query() }), { message: NOT_FOUND });
  }
});

test("with the flag off the public cannot open the preview, an allowed Discord id can", async () => {
  const anonymous = await pages({ LEGAL_PREVIEW_USER_IDS: "123456789012345678" });
  await assert.rejects(() => anonymous.preview.default({ params: query({ doc: "terms" }), searchParams: query() }), { message: NOT_FOUND });

  const stranger = await pages({ LEGAL_PREVIEW_USER_IDS: "123456789012345678" }, { userId: "user_x", discordIds: ["999999999999999999"] });
  await assert.rejects(() => stranger.preview.default({ params: query({ doc: "terms" }), searchParams: query() }), { message: NOT_FOUND });

  const unlisted = await pages({}, { userId: "user_a" });
  await assert.rejects(() => unlisted.preview.default({ params: query({ doc: "terms" }), searchParams: query() }), { message: NOT_FOUND });

  const allowed = await pages({ LEGAL_PREVIEW_USER_IDS: "123456789012345678" }, { userId: "user_a" });
  await assert.rejects(() => allowed.preview.default({ params: query({ doc: "nope" }), searchParams: query() }), { message: NOT_FOUND });
  const tree = await render(allowed.preview.default({ params: query({ doc: "seller-terms" }), searchParams: query({ lang: "en" }) }));
  const text = texts(tree);
  assert.match(text, /Seller terms/);
  assert.match(text, /DRAFT: this document is not in force yet/);
  assert.match(text, new RegExp(content.currentVersion("seller_terms")));
  assert.ok(hrefs(tree).includes("/legal/preview/seller-terms?lang=pl"));
  assert.ok(hrefs(tree).includes("/legal/preview/dpa?lang=en"));
  assert.ok(!hrefs(tree).includes("/seller-terms?lang=pl"));
  assert.deepEqual(JSON.parse(JSON.stringify(allowed.preview.metadata.robots)), { index: false, follow: false });

  const development = await pages({ NODE_ENV: "development" });
  const dev = texts(await render(development.preview.default({ params: query({ doc: "privacy" }), searchParams: query() })));
  assert.match(dev, /Polityka prywatności/);
});

test("with the flag on every route renders v2 in Polish by default and in English on ?lang=en", async () => {
  const p = await pages({ LEGAL_V2_PUBLISHED: "true" });
  const cases = [
    [p.privacy, "privacy", "Polityka prywatności", "Privacy policy"],
    [p.terms, "terms", "Regulamin", "Terms of service"],
    [p.sellerTerms, "seller-terms", "Warunki dla sprzedawców", "Seller terms"],
    [p.cookies, "cookies", "Polityka cookies", "Cookie policy"],
    [p.dpa, "dpa", "Umowa powierzenia przetwarzania danych osobowych", "Data processing agreement"],
  ];
  for (const [page, slug, pl, en] of cases) {
    const polish = await render(page.default({ searchParams: query() }));
    assert.ok(texts(polish).includes(pl), slug);
    assert.doesNotMatch(texts(polish), /PROJEKT: dokument nie jest jeszcze obowiązujący/);
    assert.match(texts(polish), /Wersja\s*:\s*2026-12-05/);
    assert.ok(hrefs(polish).includes(`/${slug}?lang=en`), slug);
    assert.ok(hrefs(polish).includes("/seller-terms?lang=pl"), slug);

    const english = await render(page.default({ searchParams: query({ lang: "en" }) }));
    assert.ok(texts(english).includes(en), slug);
    assert.doesNotMatch(texts(english), /DRAFT: this document is not in force yet/);
    assert.match(texts(english), /Version\s*:\s*2026-12-05/);
    assert.ok(hrefs(english).includes(`/${slug}?lang=pl`), slug);

    const unknown = await render(page.default({ searchParams: query({ lang: "de" }) }));
    assert.ok(texts(unknown).includes(pl), slug);

    const metadata = await page.generateMetadata({ searchParams: query({ lang: "en" }) });
    assert.equal(metadata.title, `${en} • quickpay`);
    assert.equal(metadata.robots, undefined);
  }
  const cookies = await render(p.cookies.default({ searchParams: query() }));
  assert.ok(texts(cookies).includes("cookie-settings"));
});

test("the pay page shows a plain buyer notice with links only when the flag is on", async () => {
  const env = {};
  const flag = await legalFlag(env);
  const page = await loadJsx("src/app/pay/[id]/page.js", {
    "next/image": { default: () => null },
    "@/lib/prisma": { prisma: { payLink: { findUnique: async () => ({ id: "pl_1", url: "https://checkout.stripe.com/c/pay/cs_1", expiresAt: new Date(Date.now() + 60_000), status: "PENDING", productName: "VIP", guildId: null, sellerId: null }) } } },
    "@/components/pay/PayShell": { default: ({ children }) => ({ type: "shell", props: { children } }), LockIcon: () => null, discordUrl: () => "", primaryLinkClass: "", secondaryLinkClass: "" },
    "@/components/pay/PayRedirect": { default: () => null },
    "@/lib/legal-flag": flag,
  }, { process: { env } });
  const off = await render(page.default({ params: query({ id: "pl_1" }) }));
  assert.doesNotMatch(texts(off), /You are buying from the seller/);
  assert.equal(elements(off, "input").length, 0);

  env.LEGAL_V2_PUBLISHED = "true";
  const on = await render(page.default({ params: query({ id: "pl_1" }) }));
  assert.match(texts(on), /You are buying from the seller/);
  assert.ok(hrefs(on).includes("/terms?lang=en"));
  assert.ok(hrefs(on).includes("/privacy?lang=en"));
  assert.equal(elements(on, "input").length, 0);
});

test("in production the flag cannot publish documents that are still DRAFT or carry the owner marker, unless overridden", async () => {
  const errors = [];
  const ready = await legalContent();
  const draft = {
    ...ready,
    DOCUMENTS: Object.fromEntries(Object.entries(ready.DOCUMENTS).map(([id, doc]) => [id, { ...doc, status: "DRAFT" }])),
    legalText: () => ({ privacy: { title: `OWNER CONFIRMATION REQUIRED: address` } }),
  };
  const flag = await loadModuleWithConsole({ LEGAL_V2_PUBLISHED: "true", NODE_ENV: "production" }, errors, draft);
  assert.equal(flag.legalDraftReasons().length, 2);
  assert.equal(flag.legalDraftBlocked({ LEGAL_V2_PUBLISHED: "true", NODE_ENV: "production" }), true);
  assert.equal(flag.legalPublished({ LEGAL_V2_PUBLISHED: "true", NODE_ENV: "production" }), false);
  assert.equal(flag.legalPublished({ LEGAL_V2_PUBLISHED: "true", NODE_ENV: "production" }), false);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /LEGAL_V2_ALLOW_DRAFT/);
  assert.equal(flag.legalPublished({ LEGAL_V2_PUBLISHED: "true", NODE_ENV: "production", LEGAL_V2_ALLOW_DRAFT: "1" }), true);
  assert.equal(flag.legalPublished({ LEGAL_V2_PUBLISHED: "true", NODE_ENV: "development" }), true);
  assert.equal(flag.legalPublished({ NODE_ENV: "production", LEGAL_V2_ALLOW_DRAFT: "1" }), false);
  assert.equal(flag.buyerLegalLinks({ LEGAL_V2_PUBLISHED: "true", NODE_ENV: "production" }), null);

  const marked = await loadModuleWithConsole({}, errors, { ...ready, legalText: (lang) => (lang === "en" ? { x: "OWNER CONFIRMATION REQUIRED: x" } : ready.legalText(lang)) });
  assert.deepEqual(Array.from(marked.legalDraftReasons()), ["documents still contain OWNER CONFIRMATION REQUIRED"]);

  const real = await loadModuleWithConsole({}, errors);
  assert.deepEqual(Array.from(real.legalDraftReasons()), []);
  assert.equal(real.legalDraftBlocked({ LEGAL_V2_PUBLISHED: "true", NODE_ENV: "production" }), false);
  assert.equal(real.legalPublished({ LEGAL_V2_PUBLISHED: "true", NODE_ENV: "production" }), true);
  assert.equal(real.legalPublished({ NODE_ENV: "production" }), false);
  assert.equal(errors.length, 1);

  const pages = await import("node:fs/promises").then((fs) => fs.readFile(new URL("../.env.example", import.meta.url), "utf8"));
  assert.match(pages, /^LEGAL_V2_ALLOW_DRAFT=/m);
});

async function loadModuleWithConsole(env, errors, content = null) {
  const { loadModule } = await import("./helpers.mjs");
  return loadModule("src/lib/legal-flag.js", { "@/content/legal-v2": content ?? (await legalContent()) }, { process: { env }, console: { error: (message) => errors.push(String(message)) } });
}
