import { prisma } from "@/lib/prisma";
import { requireOwnWorkspace } from "@/lib/workspace";
import { getBaseUrl } from "@/lib/stripe";
import { TREND_DAYS } from "@/lib/dash-stats";
import { getT } from "@/lib/i18n-server";
import { GOAL_SELECT, progressOf, sellableProducts } from "@/lib/goals";
import { serialiseGoal } from "@/lib/goal-view";
import { tipSettingsFor } from "@/lib/tips";
import { isFlagged } from "@/lib/tip-text";
import { websiteLabel } from "@/lib/website-name";
import { chargesEnabled } from "@/lib/guilds";
import { setupPlaces } from "@/lib/setup-places";
import Tabs from "@/components/dash/Tabs";
import { MoneyLines, PageHeader, StatCard, StatGrid } from "@/components/dash/ui";
import TipMessages from "@/components/dash/tips/TipMessages";
import GoalsPanel from "@/components/dash/tips/GoalsPanel";
import OverlayPanel from "@/components/dash/tips/OverlayPanel";
import TipProducts from "@/components/dash/tips/TipProducts";
import TipsSetupHost from "@/components/dash/tips/TipsSetupHost";
import SetupStart from "@/components/dash/setup/SetupStart";
import { openSecret } from "@/lib/stored-secret";
import { readOverlay } from "@/lib/overlay-settings";
import { featureCheck } from "@/lib/plan-features";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Tips and goals") };
}

const DAY_MS = 24 * 60 * 60 * 1000;

async function loadTips(userId, t) {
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
      when: t.relative(tip.createdAt, now),
      at: tip.createdAt.toISOString(),
      amount: Number(tip.sale.amount),
      currency: tip.sale.currency,
      product: tip.sale.itemName,
      place: tip.sale.source === "WEBSITE" ? (tip.sale.website ? websiteLabel(tip.sale.website) : t("Website")) : tip.sale.guild?.name || t("Discord server"),
      source: tip.sale.source,
      refunded: Boolean(tip.sale.refundedAt) || tip.sale.disputeOutcome === "lost",
      refundedAmount: tip.sale.refundedAmount ? Number(tip.sale.refundedAmount) : 0,
    })),
    recent: recent
      .map((row) => ({ currency: row.currency, amount: Number(row._sum.amount ?? 0), count: row._count._all }))
      .sort((a, b) => b.amount - a.amount),
    goals: await Promise.all(goals.map(async (goal) => serialiseGoal(goal, await progressOf(goal)))),
    alertToken: settings.alertToken,
    supportersToken: settings.supportersToken,
    overlay: readOverlay(settings.overlay),
    announceWebhookUrl: openSecret("tipAnnounceWebhookUrl", userId, settings.announceWebhookUrl) ?? "",
    products,
  };
}

export default async function TipsPage({ searchParams }) {
  const user = await requireOwnWorkspace();
  const t = await getT();
  const { tab } = await searchParams;
  const [data, places, stripeReady] = await Promise.all([loadTips(user.id, t), setupPlaces(user.id, t), chargesEnabled(user.stripeAccountId)]);
  const origin = getBaseUrl();
  // The custom overlay look is the Pro "branding" feature; the server checks it again on every save.
  const look = featureCheck(user, "branding");
  const plan = { pro: look.allowed, upgrade: look.upgrade?.name ?? null };

  const tipProducts = [
    ...data.products.buttons.map((product) => ({ ...product, kind: "website" })),
    ...data.products.guildProducts.map((product) => ({ ...product, kind: "discord" })),
  ].filter((product) => product.tip);
  const supporters = data.recent.reduce((sum, row) => sum + row.count, 0);
  const activeGoals = data.goals.filter((goal) => !goal.progress.ended && !goal.progress.reached).length;
  const mainCurrency = tipProducts[0]?.currency ?? data.recent[0]?.currency ?? "EUR";

  const tabs = [
    { key: "messages", label: t("Messages"), count: data.tips.length },
    { key: "goals", label: t("Goals"), count: data.goals.length },
    { key: "overlays", label: t("Overlays") },
    { key: "products", label: t("Tip products"), count: tipProducts.length },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={t("TIPS")}
        title={t("Tips and goals")}
        description={t("Let supporters pay what they want with a name and a message, count it towards a goal and show it on stream.")}
        actions={<SetupStart flow="tips">{tipProducts.length ? t("Add a tip product") : t("Set up tips")}</SetupStart>}
      />

      <TipsSetupHost
        places={places}
        products={data.products}
        ownerName={user.name ?? ""}
        alertToken={data.alertToken}
        origin={origin}
        stripeReady={stripeReady}
        defaultCurrency={mainCurrency}
      />

      <StatGrid label={t("Tip numbers")} columns={3}>
        <StatCard t={t} label={t("TIPS, {days} DAYS", { days: TREND_DAYS })}>
          <MoneyLines lines={data.recent} empty={mainCurrency} t={t} />
        </StatCard>
        <StatCard t={t} label={t("SUPPORTERS, {days} DAYS", { days: TREND_DAYS })} hint={t("Paid tips, refunds left out")}>
          {supporters}
        </StatCard>
        <StatCard t={t} label={t("ACTIVE GOALS")} hint={data.goals.length ? t("{count} in total", { count: data.goals.length }) : t("None yet")}>
          {activeGoals}
        </StatCard>
      </StatGrid>

      <Tabs
        label={t("Tip sections")}
        idPrefix="tips-tab"
        initial={typeof tab === "string" ? tab : "messages"}
        tabs={tabs}
        panels={{
          messages: <TipMessages initialTips={data.tips} hasProducts={tipProducts.length > 0} />,
          goals: <GoalsPanel initialGoals={data.goals} products={data.products} origin={origin} plan={plan} />,
          overlays: (
            <OverlayPanel
              origin={origin}
              initialToken={data.alertToken}
              initialSupportersToken={data.supportersToken}
              initialOverlay={data.overlay}
              initialWebhookUrl={data.announceWebhookUrl}
              currency={mainCurrency}
              plan={plan}
            />
          ),
          products: <TipProducts products={tipProducts} t={t} />,
        }}
      />
    </div>
  );
}
