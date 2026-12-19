import assert from "node:assert/strict";
import { test } from "node:test";

import { loadModule } from "./helpers.mjs";

const stats = await loadModule("src/content/stats.js", {}, { Intl, Math, Number });

test("usage totals add the live count to each offset and round down", () => {
  const totals = stats.usageTotals({ servers: 7.9, websites: 4, buyers: 12, salesVolume: 1999.99 });
  assert.deepEqual(JSON.parse(JSON.stringify(totals)), [
    { key: "servers", value: 27 },
    { key: "websites", value: 14 },
    { key: "buyers", value: 112 },
    { key: "salesVolume", value: 17, thousands: true, currency: "USD" },
  ]);
});

test("usage totals fall back to the offsets alone", () => {
  assert.deepEqual(
    [...stats.usageTotals().map((item) => item.value)],
    [20, 10, 100, 16]
  );
});

test("an item with a null offset is hidden", () => {
  assert.deepEqual([...stats.usageTotals({}, [{ key: "servers", offset: null }, { key: "buyers", offset: 5 }]).map((item) => item.key)], ["buyers"]);
});

test("sales sums convert to USD with the fixed rates and skip unknown currencies", () => {
  assert.equal(stats.toUsd([{ currency: "USD", amount: 10 }, { currency: "PLN", amount: 100 }, { currency: "XXX", amount: 50 }], { USD: 1, PLN: 0.25 }), 35);
});

test("every checkout currency has a USD rate", () => {
  const currencies = Object.keys(stats.USD_RATES);
  for (const code of ["PLN", "EUR", "USD", "GBP", "CAD", "AUD", "CHF", "SEK", "NOK", "DKK", "CZK", "BRL", "JPY"]) assert.ok(currencies.includes(code), code);
});
