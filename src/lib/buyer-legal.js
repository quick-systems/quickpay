// Absolute links to the terms and privacy policy for buyers outside the site: Discord, the embed and product pages.
export function buyerLegalLinks(env = process.env, locale = "en") {
  const base = String(env?.NEXTAUTH_URL || "http://localhost:3000").replace(/\/+$/, "");
  const lang = locale === "pl" ? "pl" : "en";
  return { terms: `${base}/terms?lang=${lang}`, privacy: `${base}/privacy?lang=${lang}` };
}
