import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");
const pure = { Intl, Math, JSON, URL };
// Objects made inside the module's own context have that context's prototypes; compare them as plain data.
const plain = (value) => JSON.parse(JSON.stringify(value));

const seo = await loadModule("src/lib/seo.js", {}, pure);
const robots = await loadModule("src/app/robots.js", { "@/lib/seo": seo }, pure);
const siteLang = await loadModule("src/lib/site-lang.js", {}, pure);
const pageLang = await loadModule("src/lib/page-lang.js", {}, pure);

// A product page row as productSitemapQuery selects it, eligible unless a test changes it.
const row = (overrides = {}) => ({
  pageSlug: "vip-rank",
  pageEnabled: true,
  updatedAt: new Date("2026-12-01T10:00:00Z"),
  ...overrides,
  website: {
    domain: "https://shop.example.com",
    ...overrides.website,
    owner: { stripeAccountId: "acct_1", deletedAt: null, deletionRequestedAt: null, ...overrides.website?.owner },
  },
});

// A page as loadProductPage returns it (only for pages that are switched on and whose seller was not deleted).
const page = (overrides = {}) => ({
  id: "btn_1",
  slug: "vip-rank",
  name: "VIP rank",
  price: 9.99,
  currency: "USD",
  tip: null,
  description: "Access to the VIP channels.",
  imageUrl: null,
  shop: "Example Shop",
  ...overrides,
  owner: { id: "user_1", stripeAccountId: "acct_1", deletedAt: null, deletionRequestedAt: null, ...overrides.owner },
});

// The sitemap as it runs with lib/seo as shipped, or with a changed copy of it.
async function loadSitemap(findMany, { module = seo } = {}) {
  const calls = [];
  const prisma = {
    checkoutButton: {
      findMany: async (query) => {
        calls.push(query);
        return findMany(query);
      },
    },
  };
  const loaded = await loadModule(
    "src/app/sitemap.js",
    { "@/lib/prisma": { prisma }, "@/lib/seo": module, "@/lib/page-lang": pageLang, "@/lib/site-lang": siteLang, "@/lib/locales": await loadModule("src/lib/locales.js", {}, pure) },
    { ...pure, console: { error() {}, log() {}, warn() {} } }
  );
  return { sitemap: loaded.default, calls };
}

test("robots.txt opens public pages, closes session, checkout, preview and overlay routes, and names the sitemap", () => {
  const config = robots.default();
  assert.equal(config.rules.length, 1);
  const [rule] = config.rules;
  assert.equal(rule.userAgent, "*");
  assert.equal(rule.allow, "/");
  for (const path of ["/dash", "/api/", "/admin", "/pay/", "/paid", "/popup-preview", "/embed-preview", "/overlay/", "/auth"]) {
    assert.ok(rule.disallow.includes(path), `${path} is disallowed`);
  }
  assert.equal(config.sitemap, "https://quickpay.kotelek.dev/sitemap.xml");

  // Robots rules match by prefix: nothing public may start with a disallowed path.
  const blocked = (path) => rule.disallow.some((prefix) => path.startsWith(prefix));
  for (const path of ["/", "/p/vip-rank", "/p/vip-rank/og", "/docs", "/terms", ...seo.LANDING_PATHS]) {
    assert.equal(blocked(path), false, `${path} stays crawlable`);
  }
  assert.equal(blocked("/pay/abc"), true);
  assert.equal(blocked("/paid"), true);
});


test("product pages that can sell are open to search engines, and the switch takes them all out", async () => {
  assert.equal(seo.INDEX_PRODUCT_PAGES, true);
  assert.equal(seo.productPageIndexable(page(), { sellable: true }), true);
  const switchedOff = { ...seo, INDEX_PRODUCT_PAGES: false, productSitemapEntries: (rows, options = {}) => seo.productSitemapEntries(rows, { ...options, enabled: false }) };
  const { sitemap, calls } = await loadSitemap(() => [row()], { module: switchedOff });
  assert.ok(!(await sitemap()).some((entry) => entry.url.includes("/p/")));
  assert.equal(calls.length, 0, "with the switch off the sitemap does not even read them");
});

test("a product page is indexable only while it is public, its seller is active and Stripe takes payments", () => {
  const indexable = (candidate, options) => seo.productPageIndexable(candidate, { enabled: true, ...options });
  assert.equal(indexable(page(), { sellable: true }), true);
  assert.equal(indexable(page(), { sellable: false }), false, "Stripe does not take payments for the seller");
  assert.equal(indexable(page(), {}), false, "unknown Stripe status counts as not sellable");
  assert.equal(indexable(null, { sellable: true }), false, "unknown slug, switched off page or deleted seller");
  assert.equal(indexable(page({ owner: { stripeAccountId: null } }), { sellable: true }), false, "no Stripe account");
  assert.equal(indexable(page({ owner: { deletedAt: new Date() } }), { sellable: true }), false, "deleted seller");
  assert.equal(indexable(page({ owner: { deletionRequestedAt: new Date() } }), { sellable: true }), false, "seller leaving");
  assert.equal(indexable(page({ slug: "Not A Slug" }), { sellable: true }), false, "malformed address");
  assert.equal(indexable(page(), { sellable: true, enabled: false }), false, "the switch turns it all off");
});

test("the sitemap reads a bounded, filtered set of product pages and lists only the eligible ones", async () => {
  const rows = [
    row(),
    row({ pageSlug: "off-page", pageEnabled: false }),
    row({ pageSlug: null }),
    row({ pageSlug: "no-stripe", website: { owner: { stripeAccountId: null } } }),
    row({ pageSlug: "deleted-seller", website: { owner: { deletedAt: new Date() } } }),
    row({ pageSlug: "leaving-seller", website: { owner: { deletionRequestedAt: new Date() } } }),
    row({ pageSlug: "deleted-site", website: { domain: "deleted-web_1" } }),
    row({ pageSlug: "link-only", website: { domain: "https://pages-abc.invalid" } }),
  ];
  const { sitemap, calls } = await loadSitemap(() => rows);
  const urls = (await sitemap()).map((entry) => entry.url);

  assert.equal(calls.length, 1);
  const [query] = calls;
  assert.equal(query.take, seo.PRODUCT_SITEMAP_LIMIT);
  assert.equal(query.take, 5000);
  assert.deepEqual(plain(query.orderBy), { updatedAt: "desc" });
  assert.equal(query.where.pageEnabled, true);
  assert.deepEqual(plain(query.where.pageSlug), { not: null });
  assert.deepEqual(plain(query.where.website.is.owner.is), { deletedAt: null, deletionRequestedAt: null, stripeAccountId: { not: null } });
  assert.deepEqual(plain(query.where.website.is.NOT), { domain: { startsWith: "deleted-" } });
  assert.equal(query.select.website.select.owner.select.stripeAccountId, true, "no buyer or private seller fields are read");

  const products = urls.filter((url) => url.includes("/p/"));
  assert.deepEqual(plain(products), ["https://quickpay.kotelek.dev/p/vip-rank", "https://quickpay.kotelek.dev/p/link-only"]);
  const entry = (await sitemap()).find((item) => item.url.endsWith("/p/vip-rank"));
  assert.equal(entry.lastModified.toISOString(), "2026-12-01T10:00:00.000Z");
});

test("the sitemap lists the homepage in every language, the landing pages, the docs and the legal pages", async () => {
  const { sitemap } = await loadSitemap(() => []);
  const entries = await sitemap();
  const urls = entries.map((entry) => entry.url);
  const base = "https://quickpay.kotelek.dev";
  assert.ok(urls.includes(`${base}/`));
  for (const lang of siteLang.SITE_LANGS) assert.ok(urls.includes(`${base}/?lang=${lang}`), lang);
  const home = entries.find((entry) => entry.url === `${base}/`);
  assert.equal(home.alternates.languages["x-default"], `${base}/`);
  assert.equal(home.alternates.languages.pl, `${base}/?lang=pl`);
  for (const path of seo.LEGAL_PATHS) assert.ok(urls.includes(`${base}${path}`), path);
  for (const path of [...seo.LANDING_PATHS, "/docs"]) {
    assert.ok(seo.servesLangVariants(path), `${path} renders ?lang=`);
    assert.ok(!urls.includes(`${base}${path}?lang=en`), `${path}: English has one address, the plain one`);
    for (const url of [`${base}${path}`, `${base}${path}?lang=pl`]) {
      const entry = entries.find((item) => item.url === url);
      assert.deepEqual(plain(entry?.alternates.languages), { en: `${base}${path}`, pl: `${base}${path}?lang=pl`, "x-default": `${base}${path}` }, url);
    }
  }
  assert.ok(!urls.some((url) => /\/(dash|api|admin|auth|pay|paid|overlay)\b/.test(url)), "no private route is listed");
  assert.equal(new Set(urls).size, urls.length, "no address twice");
});

test("a database that cannot be reached leaves product pages out instead of failing the sitemap", async () => {
  const { sitemap } = await loadSitemap(() => {
    throw new Error("database unavailable");
  });
  const urls = (await sitemap()).map((entry) => entry.url);
  assert.ok(urls.length > 10);
  assert.ok(!urls.some((url) => url.includes("/p/")));
});

test("language alternates are offered only where ?lang= really renders that language", () => {
  assert.deepEqual(plain(seo.pageAlternates("/discord-shop", { lang: "pl", paths: [] })), { canonical: "/discord-shop" });
  const served = seo.pageAlternates("/discord-shop", { lang: "pl", paths: ["/discord-shop"] });
  assert.equal(served.canonical, "/discord-shop?lang=pl");
  assert.deepEqual(plain(served.languages), { en: "/discord-shop", pl: "/discord-shop?lang=pl", "x-default": "/discord-shop" });
  assert.equal(seo.pageAlternates("/discord-shop", { lang: "pl", query: { lang: "en" }, paths: ["/discord-shop"] }).canonical, "/discord-shop");
  assert.equal(seo.pageAlternates("/discord-shop", { lang: "de", paths: ["/discord-shop"] }).canonical, "/discord-shop");

  const meta = seo.landingMetadata({ path: "/webhooks", title: "Webhooks", description: "Signed events.", paths: [] });
  assert.equal(meta.alternates.canonical, "/webhooks");
  assert.equal(meta.openGraph.url, "/webhooks");
  assert.equal(meta.openGraph.images.length, 1, "the page's preview replaces the root's whole openGraph, so it carries its image");
});

test("JSON-LD cannot close its script tag, and product data says only what the page shows", () => {
  const nasty = { name: "</script><script>alert(1)</script> & <!-- \u2028" };
  const text = seo.jsonLdString(nasty);
  assert.ok(!/[<>&\u2028\u2029]/.test(text), text);
  assert.deepEqual(plain(JSON.parse(text)), nasty);

  const product = seo.productJsonLd(page(), { sellable: true, url: "https://quickpay.kotelek.dev/p/vip-rank", image: "https://quickpay.kotelek.dev/p/vip-rank/og" });
  assert.equal(product["@type"], "Product");
  assert.equal(product.offers.price, "9.99");
  assert.equal(product.offers.priceCurrency, "USD");
  assert.equal(product.offers.availability, "https://schema.org/InStock");
  assert.equal(product.offers.url, "https://quickpay.kotelek.dev/p/vip-rank");
  assert.equal(product.offers.seller.name, "Example Shop");
  for (const key of ["aggregateRating", "review", "owner", "id"]) assert.equal(key in product, false, key);
  assert.equal(seo.productJsonLd(page({ currency: "JPY", price: 1500 }), { sellable: false, url: "x" }).offers.price, "1500");
  assert.equal(seo.productJsonLd(page({ currency: "JPY", price: 1500 }), { sellable: false, url: "x" }).offers.availability, "https://schema.org/OutOfStock");
  assert.equal(seo.productJsonLd(page({ tip: { min: 2, max: 100 } }), { sellable: true, url: "x" }), null, "pay what you want has no single price");
});

test("the homepage's structured data names quickpay by Quick Systems and prices every plan from lib/plans", async () => {
  const plans = await loadModule("src/lib/plans.js", {}, pure);
  const catalog = plans.planCatalog({});
  const app = seo.softwareApplicationJsonLd({ catalog });
  assert.equal(app.applicationCategory, "BusinessApplication");
  assert.equal(app.offers.length, plans.PLAN_IDS.length * plans.PLAN_CURRENCIES.length);
  const pro = app.offers.find((offer) => offer.name === "Pro plan" && offer.priceCurrency === "USD");
  assert.equal(pro.price, String(catalog.PRO.prices.USD));
  assert.ok(!("aggregateRating" in app) && !("review" in app));
  const org = seo.organizationJsonLd();
  assert.deepEqual(Object.keys(org).sort(), ["@context", "@id", "@type", "brand", "logo", "name", "url"]);
  assert.equal(seo.websiteJsonLd().alternateName, "quickpay by Quick Systems");
});

test("each landing page has one h1, its own metadata and a footer link, and no dashes", async () => {
  const shell = await read("src/components/seo/MarketingPage.js");
  const linked = [...shell.matchAll(/href: "(\/[a-z-]+)"/g)].map((match) => match[1]);
  assert.deepEqual(linked, [...seo.LANDING_PATHS], "the footer lists exactly the landing pages");
  for (const path of seo.LANDING_PATHS) {
    const source = await read(`src/app${path}/page.js`);
    assert.match(source, /export async function generateMetadata/, path);
    assert.equal((source.match(/<LandingHero\b/g) ?? []).length, 1, `${path} renders one hero, the one h1`);
    assert.ok(!/<h1\b/.test(source), `${path} has no h1 of its own`);
    assert.match(source, new RegExp(`const PATH = "${path}"`), path);
    assert.ok(!source.includes("\u2014"), `${path} has an em dash`);
  }
});

test("every internal link in the homepage's sections leads to a page that exists", async () => {
  const source = await read("src/components/home/Sections.js");
  const links = [...source.matchAll(/href: "(\/[^"]*)"/g)].map((match) => match[1].split("#")[0]);
  assert.ok(links.includes("/sell-digital-products"));
  for (const path of links) await assert.doesNotReject(read(`src/app${path}/page.js`), path);
});

test("the old payment links address moves for good to a real landing page", async () => {
  const { PAGE_REDIRECTS } = await import("../next.config.mjs");
  assert.deepEqual([...PAGE_REDIRECTS], [{ source: "/payment-links", destination: "/sell-digital-products", permanent: true }]);
  for (const rule of PAGE_REDIRECTS) assert.ok(seo.LANDING_PATHS.includes(rule.destination), rule.destination);
});

test("a plain landing or docs address never answers in Polish: visitors who read Polish are sent to ?lang=pl", async () => {
  const NextResponse = {
    next: (init) => ({ lang: init.request.headers.get(pageLang.PAGE_LANG_HEADER) }),
    redirect: (url, init) => ({ to: `${url.pathname}${url.search}`, status: init.status, cache: init.headers["Cache-Control"] }),
  };
  const { proxy, config } = await loadModule("src/proxy.js", { "next/server": { NextResponse } }, { URL, Headers });
  const visit = (address, sent = {}, cookie = null) => {
    const url = new URL(address, "https://quickpay.example");
    const cookies = { has: () => false, get: (name) => (name === "qp_lang" && cookie ? { value: cookie } : undefined) };
    return plain(proxy({ method: "GET", url: url.toString(), nextUrl: url, headers: new Headers(sent), cookies }));
  };
  for (const path of [...seo.LANDING_PATHS, "/docs"]) {
    assert.ok(config.matcher.includes(path), path);
    const polish = { to: `${path}?lang=pl`, status: 307, cache: "private, no-store" };
    assert.deepEqual(visit(path, { "x-vercel-ip-country": "PL" }), polish, `${path}: country`);
    assert.deepEqual(visit(path, { "accept-language": "pl-PL,pl;q=0.9,en;q=0.8" }), polish, `${path}: browser`);
    assert.deepEqual(visit(path, {}, "pl"), polish, `${path}: saved choice`);
    assert.deepEqual(visit(path), { lang: "en" }, `${path}: a crawler that names no language`);
    assert.deepEqual(visit(path, { "x-vercel-ip-country": "PL" }, "en"), { lang: "en" }, `${path}: English was chosen`);
    assert.deepEqual(visit(`${path}?lang=pl`), { lang: "pl" }, `${path}: no redirect loop`);
    assert.deepEqual(visit(`${path}?lang=en`, { "x-vercel-ip-country": "PL" }), { lang: "en" }, `${path}: ?lang=en wins`);
  }
  assert.equal(visit("/creators?ref=abc", {}, "pl").to, "/creators?ref=abc&lang=pl", "other parameters are kept");
  assert.deepEqual(visit("/", { "x-vercel-ip-country": "PL" }), { lang: "pl" }, "the homepage still follows the visitor");
});
