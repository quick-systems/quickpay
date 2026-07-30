"use client";

import { useRouter } from "next/navigation";
import { formatMoney } from "@/lib/currencies";

/**
 * The whole report on one page.
 *
 * Deliberately not paginated or tabbed: this is a page you open to answer "how
 * is it going", and every extra click is a number you did not look at. It is
 * read-only by design. Anything that can change money or delete a seller lives
 * in Stripe or in the database, both of which have an audit trail this would
 * not.
 */

const Card = ({ label, value, sub, accent = false }) => (
  <div
    className={`rounded-2xl border p-6 ${
      accent ? "border-[#b66dff]/40 bg-[#120e19]" : "border-white/10 bg-[#0d0a12]"
    }`}
  >
    <p className="font-mono text-[10px] tracking-[0.28em] text-white/35">{label}</p>
    <p
      className={`mt-3 text-3xl font-black tracking-tight ${
        accent ? "text-[#b66dff]" : "text-white"
      }`}
    >
      {value}
    </p>
    {sub ? <p className="mt-2 text-xs font-medium text-white/35">{sub}</p> : null}
  </div>
);

const Section = ({ title, note, children }) => (
  <section className="mt-12">
    <div className="flex items-baseline justify-between gap-4">
      <h2 className="text-lg font-bold text-white">{title}</h2>
      {note ? <p className="text-xs font-medium text-white/30">{note}</p> : null}
    </div>
    <div className="mt-4">{children}</div>
  </section>
);

/** Per-currency totals. Never summed across currencies, so never misleading. */
const CurrencyTable = ({ rows, empty = "Nothing yet" }) => {
  if (!rows.length) return <p className="text-sm font-medium text-white/30">{empty}</p>;

  return (
    <div className="overflow-x-auto rounded-2xl border border-white/10">
      <table className="w-full min-w-[520px] text-left text-sm">
        <thead className="bg-white/[0.03] font-mono text-[10px] tracking-[0.2em] text-white/35">
          <tr>
            <th className="px-5 py-3">CURRENCY</th>
            <th className="px-5 py-3">SALES</th>
            <th className="px-5 py-3">GROSS</th>
            <th className="px-5 py-3">YOUR FEES</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/5">
          {rows.map((row) => (
            <tr key={row.currency}>
              <td className="px-5 py-3 font-mono text-white/70">{row.currency}</td>
              <td className="px-5 py-3 text-white/60">{row.count}</td>
              <td className="px-5 py-3 text-white/60">{formatMoney(row.gross, row.currency)}</td>
              <td className="px-5 py-3 font-bold text-[#b66dff]">
                {formatMoney(row.fees, row.currency)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const when = (value) =>
  new Date(value).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

export default function AdminPanel({ stats }) {
  const router = useRouter();

  async function signOut() {
    await fetch("/api/admin/login", { method: "DELETE" });
    // Out of the panel entirely rather than back to its own login form: this
    // page is not somewhere to idle on a shared screen.
    router.push("/");
  }

  const { fees, subscriptions, sales, users, inventory, sellers } = stats;

  return (
    <div className="mx-auto w-full max-w-6xl px-6 py-10">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">QUICKPAY ADMIN</p>
          <p className="mt-2 text-sm font-medium text-white/35">
            Generated {when(stats.generatedAt)}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => router.refresh()}
            className="rounded-lg border border-white/10 px-4 py-2 text-sm font-semibold text-white/70 transition-colors duration-200 hover:border-[#b66dff]/40 hover:text-white"
          >
            Refresh
          </button>
          <button
            onClick={signOut}
            className="rounded-lg border border-white/10 px-4 py-2 text-sm font-semibold text-white/40 transition-colors duration-200 hover:border-[#ed4245]/40 hover:text-white"
          >
            Sign out
          </button>
        </div>
      </header>

      {/* Money first. It is why the page exists. */}
      <Section
        title="Subscription income"
        note="Pro is billed in USD, so this is the one figure that sums platform-wide"
      >
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Card
            label="MRR"
            value={`$${subscriptions.mrr.toFixed(2)}`}
            sub={`${subscriptions.proCount} × $${subscriptions.pricePerMonth}/mo`}
            accent
          />
          <Card label="PRO ACCOUNTS" value={subscriptions.proCount} />
          <Card
            label="ANNUALISED"
            value={`$${(subscriptions.mrr * 12).toFixed(0)}`}
            sub="MRR × 12, at today's count"
          />
          <Card
            label="PRO WITHOUT SUB ID"
            value={subscriptions.withoutSubscriptionId}
            sub={
              subscriptions.withoutSubscriptionId
                ? "Comped, or a webhook was missed"
                : "All Pro accounts traced to Stripe"
            }
          />
        </div>
      </Section>

      <Section
        title="Platform fees"
        note="Per currency. Never converted, so nothing here is an invented rate"
      >
        <div className="space-y-6">
          <div>
            <p className="mb-2 font-mono text-[10px] tracking-[0.24em] text-white/30">ALL TIME</p>
            <CurrencyTable rows={fees.allTime} empty="No completed sales yet" />
          </div>
          <div className="grid gap-6 lg:grid-cols-3">
            <div>
              <p className="mb-2 font-mono text-[10px] tracking-[0.24em] text-white/30">LAST 30 DAYS</p>
              <CurrencyTable rows={fees.last30} empty="Nothing in 30 days" />
            </div>
            <div>
              <p className="mb-2 font-mono text-[10px] tracking-[0.24em] text-white/30">LAST 7 DAYS</p>
              <CurrencyTable rows={fees.last7} empty="Nothing in 7 days" />
            </div>
            <div>
              <p className="mb-2 font-mono text-[10px] tracking-[0.24em] text-white/30">TODAY</p>
              <CurrencyTable rows={fees.today} empty="Nothing today" />
            </div>
          </div>
        </div>
      </Section>

      <Section title="Sales">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          <Card label="COMPLETED" value={sales.live} />
          <Card label="DISCORD" value={sales.bySource.guild} />
          <Card label="WEBSITE" value={sales.bySource.website} />
          <Card
            label="REFUNDED"
            value={sales.refunded}
            sub={sales.total ? `${((sales.refunded / sales.total) * 100).toFixed(1)}% of all` : null}
          />
          <Card
            label="UNDELIVERED"
            value={sales.undelivered}
            sub={sales.undelivered ? "Bot down, or a role grant failing" : "All handed out"}
          />
        </div>

        {sales.refunded > 0 ? (
          <div className="mt-6">
            <p className="mb-2 font-mono text-[10px] tracking-[0.24em] text-white/30">
              REFUNDED VALUE
            </p>
            <CurrencyTable rows={sales.refundedValue} />
          </div>
        ) : null}
      </Section>

      <Section title="Sellers" note="Top 20 by completed sales">
        {sellers.length ? (
          <div className="overflow-x-auto rounded-2xl border border-white/10">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="bg-white/[0.03] font-mono text-[10px] tracking-[0.2em] text-white/35">
                <tr>
                  <th className="px-5 py-3">SELLER</th>
                  <th className="px-5 py-3">PLAN</th>
                  <th className="px-5 py-3">SALES</th>
                  <th className="px-5 py-3">GROSS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {sellers.map((seller) => (
                  <tr key={seller.id}>
                    <td className="px-5 py-3">
                      <span className="font-semibold text-white">{seller.name || "Unnamed"}</span>
                      <span className="ml-2 text-xs text-white/30">{seller.email}</span>
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className={`rounded-full border px-2.5 py-1 text-[10px] font-bold ${
                          seller.accountType === "PRO"
                            ? "border-[#b66dff]/40 text-[#b66dff]"
                            : "border-white/10 text-white/40"
                        }`}
                      >
                        {seller.accountType}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-white/60">{seller.count}</td>
                    <td className="px-5 py-3 text-white/60">
                      {seller.gross
                        .map((g) => formatMoney(g.amount, g.currency))
                        .join(" · ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm font-medium text-white/30">No sales yet</p>
        )}
      </Section>

      <Section title="Accounts">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
          <Card label="TOTAL" value={users.total} />
          <Card label="PRO" value={users.pro} accent />
          <Card label="FREE" value={users.basic} />
          <Card
            label="STRIPE READY"
            value={users.stripeConnected}
            sub={`${users.neverConnected} cannot sell`}
          />
          <Card label="NEW · 30D" value={users.new30} sub={`${users.new7} in 7 days`} />
          <Card
            label="FEE OVERRIDES"
            value={users.withFeeOverride}
            sub="Custom deals"
          />
        </div>
      </Section>

      <Section title="What exists">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          <Card label="DISCORD SERVERS" value={inventory.guilds} />
          <Card label="SERVER PRODUCTS" value={inventory.guildProducts} />
          <Card label="WEBSITES" value={inventory.websites} />
          <Card label="CHECKOUT BUTTONS" value={inventory.checkoutButtons} />
          <Card label="DISCOUNT CODES" value={inventory.discountCodes} />
        </div>
      </Section>

      <Section title="Recent sales" note="Last 15, newest first">
        {sales.recent.length ? (
          <div className="overflow-x-auto rounded-2xl border border-white/10">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-white/[0.03] font-mono text-[10px] tracking-[0.2em] text-white/35">
                <tr>
                  <th className="px-5 py-3">WHEN</th>
                  <th className="px-5 py-3">ITEM</th>
                  <th className="px-5 py-3">SELLER</th>
                  <th className="px-5 py-3">AMOUNT</th>
                  <th className="px-5 py-3">STATUS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {sales.recent.map((sale) => (
                  <tr key={sale.id}>
                    <td className="px-5 py-3 font-mono text-xs text-white/40">
                      {when(sale.createdAt)}
                    </td>
                    <td className="px-5 py-3 text-white">{sale.itemName}</td>
                    <td className="px-5 py-3 text-xs text-white/40">
                      {sale.seller?.email ?? "unknown"}
                    </td>
                    <td className="px-5 py-3 text-white/70">
                      {formatMoney(sale.amount, sale.currency)}
                    </td>
                    <td className="px-5 py-3">
                      {sale.refundedAt ? (
                        <span className="text-xs font-bold text-[#ed4245]">REFUNDED</span>
                      ) : sale.delivered ? (
                        <span className="text-xs font-bold text-[#2dd4a7]">DELIVERED</span>
                      ) : (
                        <span className="text-xs font-bold text-[#ffaa00]">PENDING</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm font-medium text-white/30">No sales yet</p>
        )}
      </Section>

      <Section title="Newest accounts" note="Last 10">
        <div className="overflow-x-auto rounded-2xl border border-white/10">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead className="bg-white/[0.03] font-mono text-[10px] tracking-[0.2em] text-white/35">
              <tr>
                <th className="px-5 py-3">JOINED</th>
                <th className="px-5 py-3">NAME</th>
                <th className="px-5 py-3">EMAIL</th>
                <th className="px-5 py-3">PLAN</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {users.recent.map((user) => (
                <tr key={user.id}>
                  <td className="px-5 py-3 font-mono text-xs text-white/40">
                    {when(user.createdAt)}
                  </td>
                  <td className="px-5 py-3 text-white">{user.name || "Unnamed"}</td>
                  <td className="px-5 py-3 text-xs text-white/40">{user.email}</td>
                  <td className="px-5 py-3 text-xs font-bold text-white/50">{user.accountType}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <p className="mt-14 text-xs font-medium text-white/20">
        Read only. Refunds, payouts and account changes happen in Stripe or the database, both of
        which keep an audit trail this page would not.
      </p>
    </div>
  );
}
