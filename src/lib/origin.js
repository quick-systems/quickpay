export function returnUrlFor(path, base, fallbackPath) {
  const fallback = `${base}${fallbackPath}`;
  if (typeof path !== "string" || !path.startsWith("/") || path.startsWith("//")) return fallback;
  if (path.includes("\\")) return fallback;

  try {
    const url = new URL(path, base);
    return url.origin === new URL(base).origin ? url.toString() : fallback;
  } catch {
    return fallback;
  }
}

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

export function sameOriginUrl(value, origin) {
  if (typeof value !== "string" || !origin) return null;
  const text = value.trim();
  if (!text) return null;
  try {
    const url = new URL(text);
    return url.origin === origin ? url.toString() : null;
  } catch {
    return null;
  }
}

// A website or button return address: empty clears it, anything else must be a full URL on the website's origin.
export function returnAddress(value, origin) {
  if (value === null || value === undefined || (typeof value === "string" && !value.trim())) return { value: null };
  const url = sameOriginUrl(value, origin);
  return url ? { value: url } : { error: `The return address must be a full URL on ${origin}` };
}

export function safeCallbackPath(raw, fallback = "/dash") {
  if (typeof raw !== "string" || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return fallback;
  if (/[\u0000-\u001f]/.test(raw)) return fallback;
  return raw;
}
