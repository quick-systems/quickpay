const LEGAL_PATHS = ["/terms", "/privacy", "/cookies", "/seller-terms", "/dpa"];

const SITE_URL = (process.env.NEXTAUTH_URL || "https://quickpay.kotelek.dev").replace(/\/$/, "");

export default function sitemap() {
  const now = new Date();
  return [
    { url: `${SITE_URL}/`, lastModified: now, changeFrequency: "weekly", priority: 1 },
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
