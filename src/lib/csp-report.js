// Browsers send CSP violations in three shapes: the legacy report-uri body ({ "csp-report": {...} }, Firefox),
// the Reporting API batch ([{ type: "csp-violation", body: {...} }], Chromium) and a single report of that kind
// ({ type: "csp-violation", body: {...} }, Safari's report-uri).
// Only a small, privacy-safe summary is kept: the directive, where the blocked resource came from and the page
// route. Query strings and fragments are dropped and tokens or ids in the path are masked, so nothing secret in a
// URL reaches the logs.

export const MAX_REPORT_BYTES = 16 * 1024;

const KEYWORDS = new Set(["inline", "eval", "data", "blob", "self", "wasm-eval", "trusted-types-policy", "trusted-types-sink"]);

const clip = (value, length = 120) => (typeof value === "string" ? value.slice(0, length) : null);

function source(value) {
  if (typeof value !== "string" || !value) return null;
  if (KEYWORDS.has(value)) return value;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.origin : url.protocol.replace(/:$/, "");
  } catch {
    return clip(value, 40);
  }
}

// Pages whose address carries a secret or an identifier (an invite token, an overlay token, a checkout id) are
// logged as their route, and any other long id-like segment is masked too: the route is all a violation needs.
const ROUTES = [
  [/^\/dash\/team\/join\/[^/]+/, "/dash/team/join/:token"],
  [/^\/overlay\/(alerts|goal|supporters)\/[^/]+/, "/overlay/$1/:token"],
  [/^\/pay\/[^/]+/, "/pay/:id"],
  [/^\/p\/[^/]+/, "/p/:slug"],
  [/^\/dash\/(websites|guilds)\/(?!new(?:\/|$))[^/]+/, "/dash/$1/:id"],
];
const ID_LIKE = /^(?=[^/]*\d)[A-Za-z0-9_-]{16,}$/;

export function routeOf(pathname) {
  let route = pathname;
  for (const [pattern, replacement] of ROUTES) {
    if (pattern.test(route)) {
      route = route.replace(pattern, replacement);
      break;
    }
  }
  return route
    .split("/")
    .map((segment) => (ID_LIKE.test(segment) ? ":id" : segment))
    .join("/");
}

function path(value) {
  if (typeof value !== "string" || !value) return null;
  try {
    return clip(routeOf(new URL(value).pathname));
  } catch {
    return null;
  }
}

function summarize(body) {
  if (!body || typeof body !== "object") return null;
  const directive = body.effectiveDirective ?? body["effective-directive"] ?? body["violated-directive"];
  if (typeof directive !== "string") return null;
  return {
    directive: clip(directive.split(" ")[0], 40),
    blocked: source(body.blockedURL ?? body["blocked-uri"]),
    page: path(body.documentURL ?? body["document-uri"]),
    file: source(body.sourceFile ?? body["source-file"]),
    disposition: clip(body.disposition, 12),
  };
}

export function parseCspReports(text) {
  if (typeof text !== "string" || !text || text.length > MAX_REPORT_BYTES) return [];
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return [];
  }
  const reports = Array.isArray(data) ? data : [data];
  const bodies = reports.map((report) => (report?.type === "csp-violation" ? report.body : report?.["csp-report"]));
  return bodies.map(summarize).filter(Boolean).slice(0, 20);
}
