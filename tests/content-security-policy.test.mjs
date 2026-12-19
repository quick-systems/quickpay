import assert from "node:assert/strict";
import { test } from "node:test";

const load = async () => (await import(`../next.config.mjs?${Date.now()}`));

const directives = (policy) =>
  new Map(policy.split(";").map((part) => part.trim().split(/\s+/)).map(([name, ...values]) => [name, values]));

test("every page sends a report-only CSP that allows what the app loads and is never enforced", async () => {
  const { default: config, contentSecurityPolicy } = await load();
  const rules = await config.headers();
  const all = rules.find((rule) => rule.source === "/:path*");
  const keys = all.headers.map((h) => h.key);
  assert.ok(keys.includes("Content-Security-Policy-Report-Only"));
  assert.ok(!rules.some((rule) => rule.headers.some((h) => h.key === "Content-Security-Policy")));
  assert.equal(all.headers.find((h) => h.key === "Content-Security-Policy-Report-Only").value, contentSecurityPolicy);

  const csp = directives(contentSecurityPolicy);
  assert.deepEqual(csp.get("default-src"), ["'self'"]);
  assert.ok(csp.get("script-src").includes("'self'"));
  assert.ok(csp.get("script-src").includes("'unsafe-inline'"));
  assert.ok(csp.get("script-src").includes("https://js.stripe.com"));
  assert.ok(!csp.get("script-src").includes("'unsafe-eval'"));
  assert.ok(csp.get("img-src").includes("https://cdn.discordapp.com"));
  assert.ok(csp.get("img-src").includes("https://raw.githubusercontent.com"));
  assert.ok(csp.get("frame-src").includes("https://js.stripe.com"));
  assert.ok(csp.get("form-action").includes("https://discord.com"));
  assert.deepEqual(csp.get("object-src"), ["'none'"]);
  assert.deepEqual(csp.get("frame-ancestors"), ["'self'"]);
  assert.ok(!contentSecurityPolicy.includes("*;") && !csp.get("default-src").includes("*"));
});

test("the report-only policy names a reporting endpoint every browser can use", async () => {
  const { default: config, contentSecurityPolicy } = await load();
  const all = (await config.headers()).find((rule) => rule.source === "/:path*");
  const csp = directives(contentSecurityPolicy);
  assert.deepEqual(csp.get("report-uri"), ["/api/csp-report"]);
  assert.deepEqual(csp.get("report-to"), ["csp"]);
  assert.equal(all.headers.find((h) => h.key === "Reporting-Endpoints").value, 'csp="/api/csp-report"');
});

test("CSP reports are reduced to a summary without query strings, in both browser formats", async () => {
  const { parseCspReports, MAX_REPORT_BYTES } = await import("../src/lib/csp-report.js");
  const legacy = JSON.stringify({
    "csp-report": {
      "document-uri": "https://quickpay.kotelek.dev/dash/sales?email=a@b.c",
      "violated-directive": "img-src",
      "effective-directive": "img-src",
      "blocked-uri": "https://cdn.example.com/logo.png?token=secret",
      disposition: "report",
    },
  });
  assert.deepEqual(parseCspReports(legacy), [
    { directive: "img-src", blocked: "https://cdn.example.com", page: "/dash/sales", file: null, disposition: "report" },
  ]);

  const batch = JSON.stringify([
    { type: "csp-violation", body: { documentURL: "https://quickpay.kotelek.dev/?x=1", effectiveDirective: "script-src-elem", blockedURL: "inline", sourceFile: "https://quickpay.kotelek.dev/_next/a.js?v=2", disposition: "report" } },
    { type: "deprecation", body: { id: "x" } },
  ]);
  assert.deepEqual(parseCspReports(batch), [
    { directive: "script-src-elem", blocked: "inline", page: "/", file: "https://quickpay.kotelek.dev", disposition: "report" },
  ]);

  const single = JSON.stringify({ type: "csp-violation", url: "https://quickpay.kotelek.dev/cookies?lang=pl", body: { documentURL: "https://quickpay.kotelek.dev/cookies?lang=pl", effectiveDirective: "img-src", blockedURL: "https://example.org:443/a.png?token=abc", disposition: "report" } });
  assert.deepEqual(parseCspReports(single), [
    { directive: "img-src", blocked: "https://example.org", page: "/cookies", file: null, disposition: "report" },
  ]);

  assert.deepEqual(parseCspReports("not json"), []);
  assert.deepEqual(parseCspReports(JSON.stringify({ "csp-report": { "blocked-uri": "x" } })), []);
  assert.deepEqual(parseCspReports("x".repeat(MAX_REPORT_BYTES + 1)), []);
});
