/**
 * Normalises a website URL to an origin: protocol + host + optional port, no
 * path or trailing slash (e.g. "http://localhost:3000", "https://shop.example.com").
 * Missing protocol defaults to https. Returns null if it can't be parsed.
 */
export function normaliseOrigin(input) {
  let s = String(input || "").trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = "https://" + s;
  try {
    const u = new URL(s);
    if (!u.hostname) return null;
    return u.origin;
  } catch {
    return null;
  }
}
