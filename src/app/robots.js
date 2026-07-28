const SITE_URL = (process.env.NEXTAUTH_URL || "https://quickpay.kotelek.dev").replace(/\/$/, "");

export default function robots() {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/dash", "/api"] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
