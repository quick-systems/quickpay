import { ZERO_DECIMAL } from "@/lib/currencies";
import { PAGE_LANG_PATHS } from "@/lib/page-lang";
import { PLAN_CURRENCIES, PLAN_IDS, planCatalog } from "@/lib/plans";
import { pageVisible, productPagePath, shortDescription, slugInput } from "@/lib/product-pages";

// Search engine helpers shared by the root metadata, the sitemap, robots.txt, the landing pages and the product
// pages. Everything here is pure, so the rules for what may be indexed are tested without a server or a database.

// The address search engines should list. Previews and local runs set NEXTAUTH_URL to their own address, so their
// canonicals point at themselves and never at production.
export const PRODUCTION_URL = "https://quickpay.kotelek.dev";
export const SITE_URL = String(globalThis.process?.env?.NEXTAUTH_URL || PRODUCTION_URL).replace(/\/+$/, "");

export const absoluteUrl = (path = "/", base = SITE_URL) => `${String(base).replace(/\/+$/, "")}${path.startsWith("/") ? path : `/${path}`}`;

// "quickpay" alone is also the name of an unrelated payments company, so every description that search engines or
// link previews may show names the product the same way: who makes it and what it is for.
export const BRAND = Object.freeze({
  name: "quickpay",
  publisher: "Quick Systems",
  alternateName: "quickpay by Quick Systems",
  description: "quickpay by Quick Systems is a platform for Discord monetization, digital product sales and website payments. Payments are created on the seller's own Stripe account.",
  logo: "/logo.webp",
});

// The public landing pages, one search intent each. The footer, the sitemap and the related links read this list.
export const LANDING_PATHS = Object.freeze(["/discord-shop", "/sell-digital-products", "/website-checkout", "/webhooks", "/creators"]);

// Legal documents are public and indexable; each has one address, its language picked by ?lang= or the visitor.
export const LEGAL_PATHS = Object.freeze(["/terms", "/privacy", "/cookies", "/seller-terms", "/dpa"]);

// Session, checkout, preview and overlay routes: nothing there is meant for a search result, and most of it either
// redirects to sign in or works only with a secret in the address. /pay/ keeps its slash so it never covers /paid.
// Product pages (/p/) and their link preview images (/p/<slug>/og) stay open: social networks fetch those images
// and respect robots.txt.
export const PRIVATE_PATHS = Object.freeze([
  "/dash",
  "/admin",
  "/api/",
  "/auth",
  "/pay/",
  "/paid",
  "/popup-preview",
  "/embed-preview",
  "/overlay/",
]);

export function robotsConfig(base = SITE_URL) {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: [...PRIVATE_PATHS] }],
    sitemap: absoluteUrl("/sitemap.xml", base),
  };
}

// A page whose address names its language (?lang=en, ?lang=pl) renders that language on the server only when the
// proxy passes ?lang= on for its path (PAGE_LANG_PATHS in lib/page-lang). Language alternates are offered only then,
// so a search engine is never told that /discord-shop?lang=pl is Polish while it would render in English.
export const servesLangVariants = (path, paths = PAGE_LANG_PATHS) => paths.includes(path);

const askedLang = (value) => {
  const lang = Array.isArray(value) ? value[0] : value;
  return lang === "en" || lang === "pl" ? lang : null;
};

/**
 * Canonical and hreflang for a page in English and Polish. With language addresses the canonical names the
 * language that rendered (as /docs does) and the plain path is x-default, since it follows the visitor; without
 * them the plain path is the only address and the page carries no alternates.
 */
export function pageAlternates(path, { lang = "en", query = null, paths = PAGE_LANG_PATHS } = {}) {
  if (!servesLangVariants(path, paths)) return { canonical: path };
  const rendered = askedLang(query?.lang) ?? (lang === "pl" ? "pl" : "en");
  return {
    canonical: `${path}?lang=${rendered}`,
    languages: { en: `${path}?lang=en`, pl: `${path}?lang=pl`, "x-default": path },
  };
}

// The link preview every marketing page shares: the logo, as the root layout uses it.
const PREVIEW_IMAGE = Object.freeze({ url: "/logo.webp", width: 512, height: 512, alt: "quickpay" });

/** Metadata for a landing page. openGraph and twitter replace the root's whole objects, so both are complete here. */
export function landingMetadata({ path, title, description, lang = "en", query = null, paths = PAGE_LANG_PATHS }) {
  const alternates = pageAlternates(path, { lang, query, paths });
  return {
    title,
    description,
    alternates,
    openGraph: {
      type: "website",
      siteName: BRAND.name,
      url: alternates.canonical,
      title,
      description,
      locale: lang === "pl" ? "pl_PL" : "en_US",
      images: [PREVIEW_IMAGE],
    },
    twitter: { card: "summary", title, description, images: [PREVIEW_IMAGE.url] },
  };
}

/* JSON-LD ------------------------------------------------------------------------------------------------------- */

// Inside <script> the only way out of the JSON is a "</script>" (or "<!--"), so every "<" is written as its JSON
// escape; ">" and "&" too, so nothing in seller supplied text can be read as markup by any parser.
export function jsonLdString(data) {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

const CONTEXT = "https://schema.org";

export function websiteJsonLd(base = SITE_URL) {
  return {
    "@context": CONTEXT,
    "@type": "WebSite",
    "@id": `${absoluteUrl("/", base)}#website`,
    name: BRAND.name,
    alternateName: BRAND.alternateName,
    url: absoluteUrl("/", base),
    description: BRAND.description,
    publisher: { "@id": `${absoluteUrl("/", base)}#organization` },
  };
}

// Only what is true and public: the name, the address and the logo. No address, phone or social profiles.
export function organizationJsonLd(base = SITE_URL) {
  return {
    "@context": CONTEXT,
    "@type": "Organization",
    "@id": `${absoluteUrl("/", base)}#organization`,
    name: BRAND.publisher,
    url: absoluteUrl("/", base),
    logo: absoluteUrl(BRAND.logo, base),
    brand: { "@type": "Brand", name: BRAND.name },
  };
}

// The platform fee is the plan's own number from lib/plans, never a copy of it.
const feeText = (percent) => `${Number(percent).toLocaleString("en-US", { maximumFractionDigits: 2 })}% platform fee per sale`;

/** One offer per plan and billing currency, priced from lib/plans. No ratings or reviews: there are none to cite. */
export function softwareApplicationJsonLd({ base = SITE_URL, catalog = planCatalog() } = {}) {
  const offers = PLAN_IDS.flatMap((id) =>
    PLAN_CURRENCIES.map((currency) => ({
      "@type": "Offer",
      name: `${catalog[id].name} plan`,
      price: String(catalog[id].prices[currency]),
      priceCurrency: currency,
      description: `${feeText(catalog[id].feePercent)}${id === "BASIC" ? ", no monthly fee" : ", billed monthly"}`,
      url: `${absoluteUrl("/", base)}#pricing`,
    }))
  );
  return {
    "@context": CONTEXT,
    "@type": "SoftwareApplication",
    name: BRAND.name,
    alternateName: BRAND.alternateName,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    url: absoluteUrl("/", base),
    description: BRAND.description,
    publisher: { "@id": `${absoluteUrl("/", base)}#organization` },
    offers,
  };
}

/** Breadcrumbs from the homepage down: [{ name, path }]. */
export function breadcrumbJsonLd(items, base = SITE_URL) {
  return {
    "@context": CONTEXT,
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path, base),
    })),
  };
}

/* Product pages ------------------------------------------------------------------------------------------------- */

// Product pages were noindex from the start, and the docs and the dashboard told sellers so. This switch is the one
// place that lets eligible pages into search results; the docs and dashboard wording have to change with it. It stays
// off until the owner decides to change that promise to sellers: the pages still carry their title, description,
// Open Graph tags and Product data, so turning it on is this one line plus the wording.
export const INDEX_PRODUCT_PAGES = false;

// The cap on product pages in the sitemap, most recently changed first. One sitemap file holds up to 50,000.
export const PRODUCT_SITEMAP_LIMIT = 5000;

const sellerActive = (owner) => Boolean(owner?.stripeAccountId) && !owner.deletedAt && !owner.deletionRequestedAt;

/**
 * Whether a product page may be indexed. `page` is what loadProductPage returned (null for an unknown slug, a page
 * that is switched off or a deleted seller), `sellable` whether Stripe takes payments for the seller right now.
 * Product pages only exist on quickpay's own domain, so there is no custom domain to rule out.
 */
export function productPageIndexable(page, { sellable = false, enabled = INDEX_PRODUCT_PAGES } = {}) {
  if (!enabled || !page?.slug || slugInput(page.slug).error) return false;
  return sellerActive(page.owner) && sellable === true;
}

// The database side of the same rule, so the sitemap reads only pages that can qualify. Whether Stripe takes
// payments needs a Stripe call per seller, which a sitemap cannot make; a page whose seller cannot take payments
// stays listed but answers with noindex until it can.
export function productSitemapQuery(limit = PRODUCT_SITEMAP_LIMIT) {
  return {
    where: {
      pageEnabled: true,
      pageSlug: { not: null },
      website: {
        is: {
          NOT: { domain: { startsWith: "deleted-" } },
          owner: { is: { deletedAt: null, deletionRequestedAt: null, stripeAccountId: { not: null } } },
        },
      },
    },
    select: {
      pageSlug: true,
      pageEnabled: true,
      updatedAt: true,
      website: { select: { domain: true, owner: { select: { stripeAccountId: true, deletedAt: true, deletionRequestedAt: true } } } },
    },
    orderBy: { updatedAt: "desc" },
    take: limit,
  };
}

/** Sitemap entries for product page rows, checked again here so a loose query can never list a private page. */
export function productSitemapEntries(rows, { base = SITE_URL, enabled = INDEX_PRODUCT_PAGES } = {}) {
  if (!enabled) return [];
  return (rows ?? [])
    .filter((row) => pageVisible(row) && sellerActive(row.website?.owner) && !slugInput(row.pageSlug).error)
    .map((row) => ({
      url: absoluteUrl(productPagePath(row.pageSlug), base),
      lastModified: row.updatedAt ? new Date(row.updatedAt) : undefined,
      changeFrequency: "weekly",
      priority: 0.5,
    }));
}

const priceString = (price, currency) => Number(price).toFixed(ZERO_DECIMAL.has(currency) ? 0 : 2);

/**
 * Product JSON-LD for an indexable product page: what the page itself shows, nothing more. Pay what you want pages
 * have no single price, so they get none (an offer without a price would be invalid). No ratings or reviews.
 */
export function productJsonLd(page, { sellable = false, url, image } = {}) {
  if (!page || page.tip) return null;
  return {
    "@context": CONTEXT,
    "@type": "Product",
    name: page.name,
    ...(page.description ? { description: shortDescription(page.description, 500) } : {}),
    ...(image ? { image: [image] } : {}),
    url,
    offers: {
      "@type": "Offer",
      price: priceString(page.price, page.currency),
      priceCurrency: page.currency,
      availability: sellable ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      url,
      ...(page.shop ? { seller: { "@type": "Organization", name: page.shop } } : {}),
    },
  };
}
