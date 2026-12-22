import { discordWebhookUrl } from "@/lib/discord-webhook";
import { openSecret } from "@/lib/stored-secret";
import { formatMoney } from "@/lib/currencies";
import { maskTipText } from "@/lib/tip-text";
import { tipText } from "@/lib/tip-i18n";

// Takes the database client as an argument so it also runs inside the isolated test loader.

export const OVERLAY_TOKEN = /^[A-Za-z0-9_-]{32}$/;

export const ALERT_FEED_SIZE = 10;
const ALERT_WINDOW_MS = 24 * 60 * 60 * 1000;
const TEST_ALERT_MS = 60 * 1000;

const liveSale = { refundedAt: null, OR: [{ disputeOutcome: null }, { disputeOutcome: { not: "lost" } }] };

export function publicTip(tip) {
  return {
    id: tip.id,
    name: maskTipText(tip.name) || null,
    message: tip.hidden ? null : maskTipText(tip.message) || null,
    amount: Number(tip.sale.amount),
    currency: tip.sale.currency,
    at: tip.createdAt.toISOString(),
  };
}

// The recent tips an alert overlay may show. The overlay itself remembers which ones it already played.
export async function alertFeed(db, token, now = Date.now()) {
  if (!OVERLAY_TOKEN.test(String(token ?? ""))) return null;
  const settings = await db.tipSettings.findUnique({
    where: { alertToken: token },
    select: { userId: true, testAlertAt: true },
  });
  if (!settings) return null;
  const owner = await db.user.findUnique({ where: { id: settings.userId }, select: { deletedAt: true } });
  if (!owner || owner.deletedAt) return null;

  const tips = await db.tip.findMany({
    where: { sellerId: settings.userId, hidden: false, createdAt: { gte: new Date(now - ALERT_WINDOW_MS) }, sale: liveSale },
    orderBy: { createdAt: "desc" },
    take: ALERT_FEED_SIZE,
    select: { id: true, name: true, message: true, hidden: true, createdAt: true, sale: { select: { amount: true, currency: true } } },
  });
  const feed = tips.map(publicTip);

  const testAt = settings.testAlertAt ? new Date(settings.testAlertAt).getTime() : 0;
  if (testAt && now - testAt < TEST_ALERT_MS) {
    feed.unshift({
      id: `test_${testAt}`,
      name: "quickpay",
      message: "This is a test alert. Real tips look just like this.",
      amount: 5,
      currency: feed[0]?.currency ?? "EUR",
      at: new Date(testAt).toISOString(),
      test: true,
    });
  }
  return { tips: feed };
}

const discordSafe = (text) => text.replace(/([\\*_~`|>[\]#-])/g, "\\$1");

export async function announceTip(db, saleId, fetchImpl = fetch) {
  try {
    const tip = await db.tip.findUnique({
      where: { saleId },
      select: {
        sellerId: true,
        name: true,
        message: true,
        hidden: true,
        sale: { select: { amount: true, currency: true, itemName: true, website: { select: { locale: true } }, guild: { select: { locale: true } } } },
      },
    });
    if (!tip) return false;
    const settings = await db.tipSettings.findUnique({ where: { userId: tip.sellerId }, select: { announceWebhookUrl: true } });
    const url = discordWebhookUrl(openSecret("tipAnnounceWebhookUrl", tip.sellerId, settings?.announceWebhookUrl));
    if (!url) return false;

    const locale = tip.sale.guild?.locale ?? tip.sale.website?.locale ?? "en";
    const name = maskTipText(tip.name) || tipText(locale, "anonymous");
    const message = tip.hidden ? null : maskTipText(tip.message);
    const response = await fetchImpl(url, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(8_000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "quickpay",
        allowed_mentions: { parse: [] },
        embeds: [
          {
            title: tipText(locale, "tipped", { name, amount: formatMoney(Number(tip.sale.amount), tip.sale.currency) }).slice(0, 256),
            ...(message ? { description: discordSafe(message) } : {}),
            color: 0xb66dff,
            footer: { text: tip.sale.itemName.slice(0, 200) },
          },
        ],
      }),
    });
    if (!response.ok) console.error(`tip announcement for sale ${saleId} failed with ${response.status}`);
    return response.ok;
  } catch (error) {
    console.error(`tip announcement for sale ${saleId} failed:`, error?.message || error);
    return false;
  }
}
