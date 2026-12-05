import assert from "node:assert/strict";
import { test } from "node:test";
import { fillMissingStatuses } from "../scripts/subscription-status.mjs";

function fakeClient(rows) {
  const queries = [];
  return {
    rows,
    queries,
    query: async (sql, params = []) => {
      queries.push(sql);
      if (sql.startsWith("SELECT")) {
        return { rows: rows.filter((row) => row.stripeSubscriptionId && row.stripeSubscriptionStatus == null && !row.deletedAt).map(({ id, stripeSubscriptionId }) => ({ id, stripeSubscriptionId })) };
      }
      const [status, id, subId] = params;
      const row = rows.find((candidate) => candidate.id === id && candidate.stripeSubscriptionId === subId && candidate.stripeSubscriptionStatus == null && !candidate.deletedAt);
      if (!row) return { rowCount: 0 };
      row.stripeSubscriptionStatus = status;
      return { rowCount: 1 };
    },
  };
}

test("statuses missing since before the status column are read from Stripe, only with --commit", async () => {
  const rows = [
    { id: "u_canceled", stripeSubscriptionId: "sub_1", stripeSubscriptionStatus: null, accountType: "BASIC" },
    { id: "u_past_due", stripeSubscriptionId: "sub_2", stripeSubscriptionStatus: null, accountType: "BASIC" },
    { id: "u_known", stripeSubscriptionId: "sub_3", stripeSubscriptionStatus: "active" },
    { id: "u_deleted", stripeSubscriptionId: "sub_4", stripeSubscriptionStatus: null, deletedAt: new Date() },
    { id: "u_missing", stripeSubscriptionId: "sub_gone", stripeSubscriptionStatus: null },
  ];
  const statuses = { sub_1: "canceled", sub_2: "past_due" };
  const stripe = { subscriptions: { retrieve: async (id) => {
    if (!statuses[id]) throw Object.assign(new Error("No such subscription"), { code: "resource_missing" });
    return { id, status: statuses[id] };
  } } };
  const client = fakeClient(rows);
  const logs = [];
  const dry = await fillMissingStatuses(client, stripe, { log: (line) => logs.push(line) });
  assert.deepEqual(dry, { checked: 3, updated: 0, failed: 1, statuses: { canceled: 1, past_due: 1 } });
  assert.ok(client.queries.every((sql) => sql.startsWith("SELECT")));
  assert.equal(rows[0].stripeSubscriptionStatus, null);

  const done = await fillMissingStatuses(client, stripe, { commit: true, log: () => {} });
  assert.equal(done.updated, 2);
  assert.equal(rows[0].stripeSubscriptionStatus, "canceled");
  assert.equal(rows[1].stripeSubscriptionStatus, "past_due");
  assert.equal(rows[3].stripeSubscriptionStatus, null);
  assert.equal(rows[4].stripeSubscriptionStatus, null);
  assert.match(logs[0], /u_missing.*resource_missing/);
});
