"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatMoney } from "@/lib/currencies";
import { formatPlanAmount, isPaidPlan, planLabel } from "@/lib/plans";
import AdminTable from "@/components/admin/AdminTable";
import EmbedTester from "@/components/admin/EmbedTester";
import PlanGrants from "@/components/admin/PlanGrants";
import { Badge, Button } from "@/components/ui/controls";
import { PageHeader, Section as DashSection, StatCard, StatGrid } from "@/components/dash/ui";
import { buttonClass, labelClass } from "@/components/ui/styles";

const Card = ({ label, value, sub, accent = false }) => (
  <StatCard label={label} hint={sub} tone={accent ? "accent" : "default"}>
    {value}
  </StatCard>
);

const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-");

const Section = ({ title, note, children }) => (
  <DashSection id={slug(title)} title={title} description={note}>
    {children}
  </DashSection>
);

const Empty = ({ children }) => <p className="text-sm font-medium text-white/45">{children}</p>;

const SubLabel = ({ children }) => <p className={`mb-2 ${labelClass}`}>{children}</p>;

const CurrencyTable = ({ rows, empty = "Nothing yet" }) => {
  if (!rows.length) return <Empty>{empty}</Empty>;

  return (
    <AdminTable minWidth="min-w-[520px]" head={["CURRENCY", "SALES", "GROSS", "YOUR FEES"]}>
      {rows.map((row) => (
        <tr key={row.currency}>
          <td className="px-5 py-3 font-mono text-white/70">{row.currency}</td>
          <td className="px-5 py-3 tabular-nums text-white/60">{row.count}</td>
          <td className="px-5 py-3 tabular-nums text-white/60">{formatMoney(row.gross, row.currency)}</td>
          <td className="px-5 py-3 font-bold tabular-nums text-[#c99bff]">{formatMoney(row.fees, row.currency)}</td>
        </tr>
      ))}
    </AdminTable>
  );
};

const PlanBadge = ({ plan, granted }) => <Badge tone={isPaidPlan(plan) ? "accent" : "neutral"}>{planLabel({ plan, granted })}</Badge>;

const pln = (amount) => formatPlanAmount(Number(amount.toFixed(2)), "PLN");

const when = (value) =>
  new Date(value).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

export default function AdminPanel({ stats, tester, grants = [], incomeAlert = null }) {
  const router = useRouter();

  async function signOut() {
    await fetch("/api/admin/login", { method: "DELETE" });
    router.push("/");
  }

  // Also ends sessions on other devices, for a cookie that may have been copied.
  async function endAllSessions() {
    if (!window.confirm("End every admin session, this one included? Everyone logs in again with the password.")) return;
    const response = await fetch("/api/admin/sessions", { method: "DELETE" });
    if (!response.ok) {
      window.alert("The sessions could not be ended. Try again.");
      return;
    }
    router.push("/");
  }

  const { fees, subscriptions, sales, users, inventory, sellers } = stats;

  return (
    <div className="qp-dash min-h-screen">
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-4 py-8 sm:px-6 sm:py-10">
        <PageHeader
          eyebrow="QUICKPAY"
          title="Admin"
          description={`Generated ${when(stats.generatedAt)}`}
          actions={
            <>
              <Link href="/admin/income" className={buttonClass("secondary")}>
                Income
              </Link>
              <Button onClick={() => router.refresh()}>Refresh</Button>
              <Button variant="dangerGhost" onClick={endAllSessions}>
                End all sessions
              </Button>
              <Button variant="dangerGhost" onClick={signOut}>
                Sign out
              </Button>
            </>
          }
        />

        {incomeAlert}

        <Section
          title="Subscription income"
          note="Plans are billed in PLN, EUR or USD, so this is an estimate at PLN list prices. Stripe has the exact figures"
        >
          <StatGrid columns={4} label="Subscription income">
            <Card
              label="MRR, ESTIMATE"
              value={pln(subscriptions.mrrEstimate)}
              sub={`${subscriptions.proCount} × ${pln(subscriptions.listPrices.PRO)} + ${subscriptions.networkCount} × ${pln(subscriptions.listPrices.NETWORK)}`}
              accent
            />
            <Card label="PRO ACCOUNTS" value={subscriptions.proCount} />
            <Card label="NETWORK ACCOUNTS" value={subscriptions.networkCount} />
            <Card
              label="PAID WITHOUT SUB ID"
              value={subscriptions.withoutSubscriptionId}
              sub={subscriptions.withoutSubscriptionId ? "Comped, or a webhook was missed" : "All paid accounts traced to Stripe"}
            />
          </StatGrid>
        </Section>

        <Section title="Platform fees" note="Per currency. Never converted, so nothing here is an invented rate">
          <div className="flex flex-col gap-6">
            <div>
              <SubLabel>ALL TIME</SubLabel>
              <CurrencyTable rows={fees.allTime} empty="No completed sales yet" />
            </div>
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <div className="min-w-0">
                <SubLabel>LAST 30 DAYS</SubLabel>
                <CurrencyTable rows={fees.last30} empty="Nothing in 30 days" />
              </div>
              <div className="min-w-0">
                <SubLabel>LAST 7 DAYS</SubLabel>
                <CurrencyTable rows={fees.last7} empty="Nothing in 7 days" />
              </div>
              <div className="min-w-0">
                <SubLabel>TODAY</SubLabel>
                <CurrencyTable rows={fees.today} empty="Nothing today" />
              </div>
            </div>
          </div>
        </Section>

        <Section title="Sales">
          <StatGrid columns={5} label="Sales">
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
          </StatGrid>

          {sales.refunded > 0 ? (
            <div>
              <SubLabel>REFUNDED VALUE</SubLabel>
              <CurrencyTable rows={sales.refundedValue} />
            </div>
          ) : null}
        </Section>

        <Section title="Sellers" note="Top 20 by completed sales">
          {sellers.length ? (
            <AdminTable minWidth="min-w-[680px]" head={["SELLER", "PLAN", "SALES", "GROSS"]}>
              {sellers.map((seller) => (
                <tr key={seller.id}>
                  <td className="px-5 py-3">
                    <span className="font-semibold text-white">{seller.name || "Unnamed"}</span>
                    <span className="ml-2 text-xs text-white/45">{seller.email}</span>
                  </td>
                  <td className="px-5 py-3">
                    <PlanBadge plan={seller.plan} granted={seller.granted} />
                  </td>
                  <td className="px-5 py-3 tabular-nums text-white/60">{seller.count}</td>
                  <td className="px-5 py-3 tabular-nums text-white/60">
                    {seller.gross.map((g) => formatMoney(g.amount, g.currency)).join(" · ")}
                  </td>
                </tr>
              ))}
            </AdminTable>
          ) : (
            <Empty>No sales yet</Empty>
          )}
        </Section>

        <Section title="Accounts">
          <StatGrid columns={6} label="Accounts">
            <Card label="TOTAL" value={users.total} />
            <Card label="PAID PLANS" value={users.pro + users.network} sub={`${users.pro} Pro, ${users.network} Network`} accent />
            <Card label="FREE" value={users.basic} />
            <Card label="STRIPE READY" value={users.stripeConnected} sub={`${users.neverConnected} cannot sell`} />
            <Card label="NEW · 30D" value={users.new30} sub={`${users.new7} in 7 days`} />
            <Card label="FEE OVERRIDES" value={users.withFeeOverride} sub="Custom deals" />
          </StatGrid>
        </Section>

        <Section
          title="Granted plans"
          note={`${users.granted} ${users.granted === 1 ? "seller has" : "sellers have"} a higher plan from a grant. Stripe never changes grants`}
        >
          <PlanGrants grants={grants} signedIn={tester?.signedIn ?? false} />
        </Section>

        <Section title="What exists">
          <StatGrid columns={5} label="What exists">
            <Card label="DISCORD SERVERS" value={inventory.guilds} />
            <Card label="SERVER PRODUCTS" value={inventory.guildProducts} />
            <Card label="WEBSITES" value={inventory.websites} />
            <Card label="CHECKOUT BUTTONS" value={inventory.checkoutButtons} />
            <Card label="DISCOUNT CODES" value={inventory.discountCodes} />
          </StatGrid>
        </Section>

        <Section title="Recent sales" note="Last 15, newest first">
          {sales.recent.length ? (
            <AdminTable minWidth="min-w-[760px]" head={["WHEN", "ITEM", "SELLER", "AMOUNT", "STATUS"]}>
              {sales.recent.map((sale) => (
                <tr key={sale.id}>
                  <td className="px-5 py-3 font-mono text-xs text-white/45">{when(sale.createdAt)}</td>
                  <td className="px-5 py-3 text-white">{sale.itemName}</td>
                  <td className="px-5 py-3 text-xs text-white/45">{sale.seller?.email ?? "unknown"}</td>
                  <td className="px-5 py-3 tabular-nums text-white/70">{formatMoney(sale.amount, sale.currency)}</td>
                  <td className="px-5 py-3">
                    {sale.refundedAt ? (
                      <Badge tone="danger">Refunded</Badge>
                    ) : sale.delivered ? (
                      <Badge tone="success">Delivered</Badge>
                    ) : (
                      <Badge tone="warning">Pending</Badge>
                    )}
                  </td>
                </tr>
              ))}
            </AdminTable>
          ) : (
            <Empty>No sales yet</Empty>
          )}
        </Section>

        <Section title="Newest accounts" note="Last 10">
          <AdminTable minWidth="min-w-[520px]" head={["JOINED", "NAME", "EMAIL", "PLAN"]}>
            {users.recent.map((user) => (
              <tr key={user.id}>
                <td className="px-5 py-3 font-mono text-xs text-white/45">{when(user.createdAt)}</td>
                <td className="px-5 py-3 text-white">{user.name || "Unnamed"}</td>
                <td className="px-5 py-3 text-xs text-white/45">{user.email}</td>
                <td className="px-5 py-3">
                  <PlanBadge plan={user.plan} granted={user.granted} />
                </td>
              </tr>
            ))}
          </AdminTable>
        </Section>

        <Section title="Test website checkout" note="Your own websites only. Stops before payment">
          <EmbedTester signedIn={tester?.signedIn ?? false} websites={tester?.websites ?? []} />
        </Section>

        <p className="text-xs font-medium text-white/40">
          Read only, apart from granted plans and the checkout test, which are written to the admin audit log. Refunds, payouts and
          subscriptions happen in Stripe.
        </p>
      </main>
    </div>
  );
}
