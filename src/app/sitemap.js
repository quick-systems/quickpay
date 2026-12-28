import { htmlLang } from "@/lib/locales";
import { bilingualPath } from "@/lib/page-lang";
import { prisma } from "@/lib/prisma";
import { absoluteUrl, INDEX_PRODUCT_PAGES, LANDING_PATHS, LEGAL_PATHS, productSitemapEntries, productSitemapQuery, servesLangVariants } from "@/lib/seo";
import { SITE_LANGS } from "@/lib/site-lang";

// Rebuilt at most once an hour, so new and switched off product pages show up without a database read per fetch.
// Only product pages carry lastModified (their own updatedAt): the other pages have no date worth stating, and a
// date that changes on every build would teach search engines to ignore it.
export const revalidate = 3600;

// The homepage renders each of the site's languages at /?lang=xx (the proxy passes it on), and plain / follows the
// visitor, so it is the x-default.
function homeEntries() {
  const languages = { ...Object.fromEntries(SITE_LANGS.map((lang) => [htmlLang(lang), absoluteUrl(`/?lang=${lang}`)])), "x-default": absoluteUrl("/") };
  return [
    { url: absoluteUrl("/"), changeFrequency: "weekly", priority: 1, alternates: { languages } },
    ...SITE_LANGS.map((lang) => ({ url: absoluteUrl(`/?lang=${lang}`), changeFrequency: "weekly", priority: 0.8, alternates: { languages } })),
  ];
}

// The plain path for English and ?lang=pl for Polish, where ?lang= renders that language on the server.
function bilingualEntries(path, { changeFrequency, priority }) {
  if (!servesLangVariants(path)) return [{ url: absoluteUrl(path), changeFrequency, priority }];
  const languages = { en: absoluteUrl(bilingualPath(path, "en")), pl: absoluteUrl(bilingualPath(path, "pl")), "x-default": absoluteUrl(path) };
  return ["en", "pl"].map((lang) => ({ url: absoluteUrl(bilingualPath(path, lang)), changeFrequency, priority, alternates: { languages } }));
}

// Product pages that may be indexed, most recently changed first. A database that cannot be reached leaves them out
// of this hour's sitemap rather than failing the whole file.
async function productEntries() {
  // While product pages stay out of search results, the sitemap does not read them at all.
  if (!INDEX_PRODUCT_PAGES) return [];
  try {
    return productSitemapEntries(await prisma.checkoutButton.findMany(productSitemapQuery()));
  } catch (error) {
    console.error("sitemap: product pages left out:", error?.message || error);
    return [];
  }
}

export default async function sitemap() {
  return [
    ...homeEntries(),
    ...LANDING_PATHS.flatMap((path) => bilingualEntries(path, { changeFrequency: "monthly", priority: 0.8 })),
    ...bilingualEntries("/docs", { changeFrequency: "weekly", priority: 0.7 }),
    ...LEGAL_PATHS.map((path) => ({ url: absoluteUrl(path), changeFrequency: "yearly", priority: 0.3 })),
    ...(await productEntries()),
  ];
}
