import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { getBaseUrl } from "@/lib/stripe";
import { relativeTime, TREND_DAYS } from "@/lib/dash-stats";
import { GOAL_SELECT, progressOf, sellableProducts } from "@/lib/goals";
import { serialiseGoal } from "@/lib/goal-view";
import { tipSettingsFor } from "@/lib/tips";
import { isFlagged } from "@/lib/tip-text";
import { websiteLabel } from "@/lib/website-name";
import Tabs from "@/components/dash/Tabs";
import { MoneyLines, PageHeader, StatCard, StatGrid } from "@/components/dash/ui";
import TipMessages from "@/components/dash/tips/TipMessages";
import GoalsPanel from "@/components/dash/tips/GoalsPanel";
import OverlayPanel from "@/components/dash/tips/OverlayPanel";
import TipProducts from "@/components/dash/tips/TipProducts";

export const dynamic = "force-dynamic";

export const metadata = { title: "Tips and goals" };

const DAY_MS = 24 * 60 * 60 * 1000;

async function loadTips(userId) {
  const now = Date.now();
  const [tips, recent, goals, settings, products] = await Promise.all([
    prisma.tip.findMany({
      where: { sellerId: userId },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        name: true,
        message: true,
        hidden: true,
        createdAt: true,
        sale: {
          select: {
            amount: true,
            currency: true,
            itemName: true,
            source: true,
            refundedAt: true,
            refundedAmount: true,
            disputeOutcome: true,
            website: { select: { name: true, domain: true } },
            guild: { select: { name: true } },
          },
        },
      },
    }),
    prisma.sale.groupBy({
      by: ["currency"],
      where: { sellerId: userId, refundedAt: null, tip: { isNot: null }, createdAt: { gte: new Date(now - TREND_DAYS * DAY_MS) } },
      _sum: { amount: true },
      _count: { _all: true },
    }),
    prisma.goal.findMany({ where: { ownerId: userId }, orderBy: { createdAt: "desc" }, select: GOAL_SELECT }),
    tipSettingsFor(userId),
    sellableProducts(userId),
  ]);

  return {
    now,
    tips: tips.map((tip) => ({
      id: tip.id,
      name: tip.name,
      message: tip.message,
      hidden: tip.hidden,
      flagged: isFlagged(tip.name) || isFlagged(tip.message),
      when: relativeTime(tip.createdAt, now),
      at: tip.createdAt.toISOString(),
      amount: Number(tip.sale.amount),
      currency: tip.sale.currency,
      product: tip.sale.itemName,
      place: tip.sale.source === "WEBSITE" ? (tip.sale.website ? websiteLabel(tip.sale.website) : "Website") : tip.sale.guild?.name || "Discord server",
      source: tip.sale.source,
      refunded: Boolean(tip.sale.refundedAt) || tip.sale.disputeOutcome === "lost",
      refundedAmount: tip.sale.refundedAmount ? Number(tip.sale.refundedAmount) : 0,
    })),
    recent: recent
      .map((row) => ({ currency: row.currency, amount: Number(row._sum.amount ?? 0), count: row._count._all }))
      .sort((a, b) => b.amount - a.amount),
    goals: await Promise.all(goals.map(async (goal) => serialiseGoal(goal, await progressOf(goal)))),
    alertToken: settings.alertToken,
    announceWebhookUrl: settings.announceWebhookUrl ?? "",
    products,
  };
}

export default async function TipsPage({ searchParams }) {
  const user = await requireUser();
  const { tab } = await searchParams;
  const data = await loadTips(user.id);
  const origin = getBaseUrl();

  const tipProducts = [
    ...data.products.buttons.map((product) => ({ ...product, kind: "website" })),
    ...data.products.guildProducts.map((product) => ({ ...product, kind: "discord" })),
  ].filter((product) => product.tip);
  const supporters = data.recent.reduce((sum, row) => sum + row.count, 0);
  const activeGoals = data.goals.filter((goal) => !goal.progress.ended && !goal.progress.reached).length;
  const mainCurrency = tipProducts[0]?.currency ?? data.recent[0]?.currency ?? "EUR";

  const tabs = [
    { key: "messages", label: "Messages", count: data.tips.length },
    { key: "goals", label: "Goals", count: data.goals.length },
    { key: "overlays", label: "Overlays" },
    { key: "products", label: "Tip products", count: tipProducts.length },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="TIPS"
        title="Tips and goals"
        description="Let supporters pay what they want with a name and a message, count it towards a goal and show it on stream."
      />

      <StatGrid label="Tip numbers" columns={3}>
        <StatCard label={`TIPS, ${TREND_DAYS} DAYS`}>
          <MoneyLines lines={data.recent} empty={mainCurrency} />
        </StatCard>
        <StatCard label={`SUPPORTERS, ${TREND_DAYS} DAYS`} hint="Paid tips, refunds left out">
          {supporters}
        </StatCard>
        <StatCard label="ACTIVE GOALS" hint={data.goals.length ? `${data.goals.length} in total` : "None yet"}>
          {activeGoals}
        </StatCard>
      </StatGrid>

      <Tabs
        label="Tip sections"
        idPrefix="tips-tab"
        initial={typeof tab === "string" ? tab : "messages"}
        tabs={tabs}
        panels={{
          messages: <TipMessages initialTips={data.tips} hasProducts={tipProducts.length > 0} />,
          goals: <GoalsPanel initialGoals={data.goals} products={data.products} origin={origin} />,
          overlays: (
            <OverlayPanel
              origin={origin}
              initialToken={data.alertToken}
              initialWebhookUrl={data.announceWebhookUrl}
              currency={mainCurrency}
            />
          ),
          products: <TipProducts products={tipProducts} />,
        }}
      />
    </div>
  );
}
