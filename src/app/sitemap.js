const LEGAL_PATHS = ["/terms", "/privacy", "/cookies", "/seller-terms", "/dpa"];

const SITE_URL = (process.env.NEXTAUTH_URL || "https://quickpay.kotelek.dev").replace(/\/$/, "");

export default function sitemap() {
  const now = new Date();
  return [
    { url: `${SITE_URL}/`, lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE_URL}/docs`, lastModified: now, changeFrequency: "monthly", priority: 0.7 },
    ...LEGAL_PATHS.map((path) => ({ url: `${SITE_URL}${path}`, lastModified: now, changeFrequency: "yearly", priority: 0.3 })),
  ];
}
