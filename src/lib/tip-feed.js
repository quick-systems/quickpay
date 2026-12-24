import { discordWebhookUrl } from "@/lib/discord-webhook";
import { openSecret } from "@/lib/stored-secret";
import { formatMoney } from "@/lib/currencies";
import { cleanTipText, maskTipText } from "@/lib/tip-text";
import { tipText } from "@/lib/tip-i18n";
import { PLAN_FIELDS, planAllows } from "@/lib/plans";
import { DEFAULT_OVERLAY, alertLook, displayTip, effectiveOverlay, supportersLook, topSupporters } from "@/lib/overlay-settings";
import { monthWindow } from "@/lib/goal-progress";
import { buyerLocale } from "@/lib/buyer-locale";

// Takes the database client as an argument so it also runs inside the isolated test loader.

export const OVERLAY_TOKEN = /^[A-Za-z0-9_-]{32}$/;

export const ALERT_FEED_SIZE = 10;
const ALERT_WINDOW_MS = 24 * 60 * 60 * 1000;
const TEST_ALERT_MS = 60 * 1000;
// Top supporters of the month are summed in code (by the name shown, after the privacy settings), from at most
// this many of the month's tips.
export const TOP_SCAN_MAX = 5000;

const liveSale = { refundedAt: null, OR: [{ disputeOutcome: null }, { disputeOutcome: { not: "lost" } }] };

// Only the typed name and message, the amount and the product name are read: never the buyer's email, Discord id
// or anything else on the sale.
export function publicTip(tip, privacy = DEFAULT_OVERLAY.privacy, withProduct = false) {
  const shown = displayTip({ name: tip.name, message: tip.message, hidden: tip.hidden, amount: tip.sale.amount, currency: tip.sale.currency }, privacy);
  return {
    id: tip.id,
    ...shown,
    ...(withProduct ? { product: cleanTipText(tip.sale.itemName ?? "") || null } : {}),
    at: tip.createdAt.toISOString(),
  };
}

// The seller behind an overlay link, with the plan fields that decide whether the Pro look applies.
async function overlayOwner(db, userId) {
  const owner = await db.user.findUnique({ where: { id: userId }, select: { deletedAt: true, ...PLAN_FIELDS } });
  return owner && !owner.deletedAt ? owner : null;
}

const testEntry = (at, currency, privacy, extra) => ({
  id: `test_${at}`,
  ...displayTip({ name: "quickpay", amount: 5, currency }, privacy),
  ...extra,
  at: new Date(at).toISOString(),
  test: true,
});

// The recent tips an alert overlay may show. The overlay itself remembers which ones it already played.
export async function alertFeed(db, token, now = Date.now()) {
  if (!OVERLAY_TOKEN.test(String(token ?? ""))) return null;
  const settings = await db.tipSettings.findUnique({
    where: { alertToken: token },
    select: { userId: true, testAlertAt: true, overlay: true },
  });
  if (!settings) return null;
  const owner = await overlayOwner(db, settings.userId);
  if (!owner) return null;
  const pro = planAllows(owner, "branding");
  const overlay = effectiveOverlay(settings.overlay, pro);
  const withProduct = overlay.alerts.template.includes("{product}");
  const minAmount = overlay.alerts.minAmount;

  const tips = await db.tip.findMany({
    where: {
      sellerId: settings.userId,
      hidden: false,
      createdAt: { gte: new Date(now - ALERT_WINDOW_MS) },
      sale: minAmount > 0 ? { ...liveSale, amount: { gte: minAmount } } : liveSale,
    },
    orderBy: { createdAt: "desc" },
    take: ALERT_FEED_SIZE,
    select: {
      id: true,
      name: true,
      message: true,
      hidden: true,
      createdAt: true,
      sale: { select: { amount: true, currency: true, ...(withProduct ? { itemName: true } : {}) } },
    },
  });
  const feed = tips.map((tip) => publicTip(tip, overlay.privacy, withProduct));

  // A test alert always plays, whatever the minimum amount, and shows the privacy settings at work.
  const testAt = settings.testAlertAt ? new Date(settings.testAlertAt).getTime() : 0;
  if (testAt && now - testAt < TEST_ALERT_MS) {
    const message = overlay.privacy.hideMessages ? null : "This is a test alert. Real tips look just like this.";
    feed.unshift(testEntry(testAt, tips[0]?.sale.currency ?? "EUR", overlay.privacy, { message, ...(withProduct ? { product: "Test" } : {}) }));
  }
  return { tips: feed, look: alertLook(settings.overlay, pro) };
}

// The supporters list: the last few supporters, or this month's top supporters by the name shown.
export async function supportersFeed(db, token, now = Date.now()) {
  if (!OVERLAY_TOKEN.test(String(token ?? ""))) return null;
  const settings = await db.tipSettings.findUnique({
    where: { supportersToken: token },
    select: { userId: true, supportersTestAt: true, overlay: true },
  });
  if (!settings) return null;
  const owner = await overlayOwner(db, settings.userId);
  if (!owner) return null;
  const pro = planAllows(owner, "branding");
  const overlay = effectiveOverlay(settings.overlay, pro);
  const { count, mode } = overlay.supporters;
  const privacy = overlay.privacy;
  const select = { name: true, createdAt: true, sale: { select: { amount: true, currency: true } } };

  let supporters;
  if (mode === "top") {
    const month = monthWindow(now, "UTC");
    const tips = await db.tip.findMany({
      where: { sellerId: settings.userId, hidden: false, createdAt: { gte: month.start, lt: month.end }, sale: liveSale },
      orderBy: { createdAt: "desc" },
      take: TOP_SCAN_MAX,
      select,
    });
    supporters = topSupporters(tips.map((tip) => ({ name: tip.name, amount: tip.sale.amount, currency: tip.sale.currency })), privacy, count);
  } else {
    const tips = await db.tip.findMany({
      where: { sellerId: settings.userId, hidden: false, sale: liveSale },
      orderBy: { createdAt: "desc" },
      take: count,
      select,
    });
    supporters = tips.map((tip) => {
      const { message: _message, ...shown } = displayTip({ name: tip.name, amount: tip.sale.amount, currency: tip.sale.currency }, privacy);
      return shown;
    });
  }

  const testAt = settings.supportersTestAt ? new Date(settings.supportersTestAt).getTime() : 0;
  if (testAt && now - testAt < TEST_ALERT_MS) {
    const { message: _message, at: _at, ...entry } = testEntry(testAt, supporters.find((row) => row.currency)?.currency ?? "EUR", privacy, {});
    supporters = [entry, ...supporters].slice(0, count);
  }
  return { supporters, look: supportersLook(settings.overlay, pro) };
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
        sale: { select: { amount: true, currency: true, itemName: true, buttonId: true, website: { select: { locale: true } }, guild: { select: { locale: true } } } },
      },
    });
    if (!tip) return false;
    const settings = await db.tipSettings.findUnique({ where: { userId: tip.sellerId }, select: { announceWebhookUrl: true } });
    const url = discordWebhookUrl(openSecret("tipAnnounceWebhookUrl", tip.sellerId, settings?.announceWebhookUrl));
    if (!url) return false;

    const button = tip.sale.buttonId ? await db.checkoutButton.findUnique({ where: { id: tip.sale.buttonId }, select: { locale: true } }) : null;
    const locale = tip.sale.guild?.locale ?? buyerLocale({ locale: button?.locale, website: tip.sale.website });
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
