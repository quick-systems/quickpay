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
