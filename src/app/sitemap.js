import { htmlLang } from "@/lib/locales";
import { SITE_LANGS } from "@/lib/site-lang";

const LEGAL_PATHS = ["/terms", "/privacy", "/cookies", "/seller-terms", "/dpa"];

const SITE_URL = (process.env.NEXTAUTH_URL || "https://quickpay.kotelek.dev").replace(/\/$/, "");

export default function sitemap() {
  const now = new Date();
  // The homepage in each of the site's languages, each listing the others.
  const home = Object.fromEntries(SITE_LANGS.map((lang) => [htmlLang(lang), `${SITE_URL}/?lang=${lang}`]));
  return [
    { url: `${SITE_URL}/`, lastModified: now, changeFrequency: "weekly", priority: 1, alternates: { languages: home } },
    ...SITE_LANGS.map((lang) => ({
      url: `${SITE_URL}/?lang=${lang}`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.8,
      alternates: { languages: home },
    })),
    ...["en", "pl"].map((lang) => ({
      url: `${SITE_URL}/docs?lang=${lang}`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.7,
      alternates: { languages: { en: `${SITE_URL}/docs?lang=en`, pl: `${SITE_URL}/docs?lang=pl` } },
    })),
    ...LEGAL_PATHS.map((path) => ({ url: `${SITE_URL}${path}`, lastModified: now, changeFrequency: "yearly", priority: 0.3 })),
  ];
}
