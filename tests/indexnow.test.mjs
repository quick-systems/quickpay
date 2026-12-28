import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { readKey, SITE, sitemapUrls, submission } from "../scripts/indexnow.mjs";

test("the IndexNow key is a 32 character hex file in public/ that holds its own name", async () => {
  assert.match(await readKey(), /^[0-9a-f]{32}$/);
});

test("IndexNow gets each sitemap address on this host once", () => {
  const xml = [`${SITE}/`, `${SITE}/creators?lang=pl`, `${SITE}/p/a?x=1&amp;y=2`, `${SITE}/`, "https://other.example.com/"].map((url) => `<url><loc>${url}</loc></url>`).join("\n");
  const urls = sitemapUrls(xml);
  assert.deepEqual(urls, [`${SITE}/`, `${SITE}/creators?lang=pl`, `${SITE}/p/a?x=1&y=2`]);
  assert.deepEqual(submission("k", urls), { host: "quickpay.kotelek.dev", key: "k", keyLocation: `${SITE}/k.txt`, urlList: urls });
});

test("IndexNow only runs by hand, never during a build or an install", async () => {
  const { scripts } = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(scripts.indexnow, "node scripts/indexnow.mjs");
  for (const [name, command] of Object.entries(scripts)) if (name !== "indexnow") assert.doesNotMatch(command, /indexnow/, name);
});
