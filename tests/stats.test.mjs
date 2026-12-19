import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";

const stats = await loadModule("src/content/stats.js", {}, { Intl, Math, Number });
const value = (key) => stats.facts.find((item) => item.key === key)?.value;

test("the landing facts come from the code", () => {
  assert.deepEqual([...stats.facts.map((item) => item.key)], ["currencies", "waysToSell", "topPlanFee", "heldBalance"]);
  assert.equal(value("currencies"), 13);
  assert.equal(value("topPlanFee"), 0);
  assert.equal(value("heldBalance"), 0);
});

test("the landing page shows no hand-set usage numbers", async () => {
  const source = await readFile(new URL("../src/content/stats.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /offset/i);
  const strip = await readFile(new URL("../src/components/StatsStrip.js", import.meta.url), "utf8");
  assert.doesNotMatch(strip, /CountUp|usage/);
});
