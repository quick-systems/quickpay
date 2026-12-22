import { createHash } from "node:crypto";

import { prisma } from "@/lib/prisma";
import { discordWebhookUrl } from "@/lib/discord-webhook";
import { openSecret } from "@/lib/stored-secret";
import { limitKey, rateLimit } from "@/lib/rate-limit";
import {
  buyerLabel,
  guildExtrasOf,
  heldBackNote,
  notificationMessage,
  reachedMilestones,
  websiteNotificationsOf,
} from "@/lib/notification-settings";

// Seller notifications ("automations"): posts to the seller's own Discord channel about their website sales, refunds,
// disputes and milestones, and about Discord products running low on codes or Discord milestones. The Stripe webhook
// calls notifySeller once per event after the payment is recorded; it never throws, so a notification that fails
// (Discord down, a deleted webhook, a database hiccup) never changes how a payment is processed.
//
// The plan is checked when a seller sets a destination or turns an event on (the routes), never here: what a seller
// set up on Pro keeps posting after a downgrade, like everything else they already have.
//
// Posts are limited per destination. A burst above the limit is counted, not posted one by one, and the next post
// says how many events were held back. Posts carry a product, amounts and an anonymous buyer label: never an email,
// a Discord id or a name, and mentions are switched off.

export const POSTS_PER_MINUTE = 5;
const HELD_WINDOW_MS = 60 * 60_000;

const COLORS = { success: 0x57f287, failure: 0xed4245, info: 0xb66dff };

const destinationKey = (url) => createHash("sha256").update(url).digest("hex").slice(0, 32);

// Takes the count of held back events for a destination and resets it, in one statement.
async function takeHeld(db, key) {
  const rows = await db.$queryRaw`
    DELETE FROM "quicksystems"."rate_limits" WHERE "key" = ${limitKey(key)} AND "resetAt" >= now() RETURNING "count"`;
  return Number(rows?.[0]?.count ?? 0);
}

/** Posts one embed to a Discord webhook within the destination's rate limit. Returns "sent", "held" or "failed". */
export async function postNotification(url, message, { db = prisma, limit = rateLimit } = {}) {
  if (!url || !message) return "failed";
  const key = destinationKey(url);
  const allowed = await limit(`seller-notify:${key}`, { limit: POSTS_PER_MINUTE, windowMs: 60_000 });
  if (!allowed.ok) {
    await limit(`seller-notify-held:${key}`, { limit: Number.MAX_SAFE_INTEGER, windowMs: HELD_WINDOW_MS });
    return "held";
  }
  const held = await takeHeld(db, `seller-notify-held:${key}`).catch(() => 0);
  const note = heldBackNote(held);
  const response = await fetch(url, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(8_000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: "quickpay",
      allowed_mentions: { parse: [] },
      embeds: [
        {
          title: message.title,
          description: note ? `${message.description}\n\n${note}` : message.description,
          color: COLORS[message.color] ?? COLORS.info,
          footer: { text: "quickpay" },
        },
      ],
    }),
  });
  return response.ok ? "sent" : "failed";
}

// Stores the milestone key; true only for the caller that stored it first, so each milestone is posted once.
export async function claimMilestone(db, targetType, targetId, key) {
  try {
    await db.sellerMilestone.create({ data: { targetType, targetId, key }, select: { id: true } });
    return true;
  } catch (error) {
    if (error?.code === "P2002") return false;
    throw error;
  }
}

async function milestones(db, { targetType, targetId, where, currency, salesEvery, revenueEvery }) {
  const [salesCount, revenue] = await Promise.all([
    db.sale.count({ where }),
    revenueEvery ? db.sale.aggregate({ where: { ...where, currency }, _sum: { amount: true } }) : null,
  ]);
  const reached = reachedMilestones({
    salesCount,
    salesEvery,
    revenue: Number(revenue?._sum?.amount ?? 0),
    revenueEvery,
    currency,
  });
  const messages = [];
  for (const milestone of reached) {
    if (await claimMilestone(db, targetType, targetId, milestone.key)) messages.push(notificationMessage("milestone", milestone));
  }
  return messages;
}

async function lowStock(db, { guildId, productId, threshold }) {
  const product = await db.guildProduct.findFirst({ where: { id: productId, guildId }, select: { id: true, name: true, useCodes: true } });
  if (!product?.useCodes) return null;
  const [left, total] = await Promise.all([
    db.productCode.count({ where: { productId, saleId: null } }),
    db.productCode.count({ where: { productId } }),
  ]);
  if (left > threshold) return null;
  // Once per stock level: adding codes changes the total, so the next run low posts again.
  if (!(await claimMilestone(db, "guild", guildId, `low-stock:${productId}:${total}`))) return null;
  return notificationMessage("lowStock", { product: product.name, left });
}

const SALE_SELECT = {
  id: true,
  sellerId: true,
  websiteId: true,
  guildId: true,
  productId: true,
  itemName: true,
  amount: true,
  currency: true,
  customerEmail: true,
  discordUserId: true,
};

const labelSecret = () => globalThis.process?.env?.STORED_SECRETS_KEY ?? "";

async function websiteEvent(db, sale, event, outcome) {
  const website = await db.website.findUnique({
    where: { id: sale.websiteId },
    select: { id: true, ownerId: true, notifyWebhookUrl: true, notifications: true },
  });
  if (!website?.notifyWebhookUrl) return [];
  const url = discordWebhookUrl(openSecret("websiteNotifyWebhookUrl", website.id, website.notifyWebhookUrl));
  if (!url) return [];
  const settings = websiteNotificationsOf(website.notifications);
  const data = { product: sale.itemName, amount: Number(sale.amount), currency: sale.currency };
  const out = [];
  if (event === "sale") {
    if (settings.sale) {
      const buyer = buyerLabel(website.ownerId, sale.customerEmail ?? sale.discordUserId, labelSecret());
      out.push(notificationMessage("sale", { ...data, buyer }));
    }
    if (settings.milestones) {
      out.push(
        ...(await milestones(db, {
          targetType: "website",
          targetId: website.id,
          where: { websiteId: website.id, refundedAt: null },
          currency: sale.currency,
          salesEvery: settings.milestoneSales,
          revenueEvery: settings.milestoneRevenue,
        }))
      );
    }
  }
  if (event === "refund" && settings.refund) out.push(notificationMessage("refund", data));
  if (event === "dispute_opened" && settings.disputeOpened) out.push(notificationMessage("disputeOpened", data));
  if (event === "dispute_closed" && settings.disputeClosed) out.push(notificationMessage("disputeClosed", { ...data, outcome }));
  return out.filter(Boolean).map((message) => ({ url, message }));
}

// Discord servers already post sales, refunds and disputes through notifyGuild; this adds low stock and milestones.
async function guildEvent(db, sale, event) {
  if (event !== "sale") return [];
  const guild = await db.guild.findUnique({ where: { id: sale.guildId }, select: { id: true, notifyOnSale: true, webhookUrl: true, notifications: true } });
  if (!guild?.notifyOnSale || !guild.webhookUrl) return [];
  const extras = guildExtrasOf(guild.notifications);
  if (!extras.lowStock && !extras.milestones) return [];
  const url = discordWebhookUrl(openSecret("guildWebhookUrl", guild.id, guild.webhookUrl));
  if (!url) return [];
  const out = [];
  if (extras.lowStock && sale.productId) out.push(await lowStock(db, { guildId: guild.id, productId: sale.productId, threshold: extras.lowStockThreshold }));
  if (extras.milestones) {
    out.push(
      ...(await milestones(db, {
        targetType: "guild",
        targetId: guild.id,
        where: { guildId: guild.id, refundedAt: null },
        currency: sale.currency,
        salesEvery: extras.milestoneSales,
        revenueEvery: extras.milestoneRevenue,
      }))
    );
  }
  return out.filter(Boolean).map((message) => ({ url, message }));
}

export const SELLER_EVENTS = Object.freeze(["sale", "refund", "dispute_opened", "dispute_closed"]);

/**
 * Posts what the seller asked to hear about one recorded event: "sale", "refund", "dispute_opened" or
 * "dispute_closed" (with `outcome`). Never throws; returns how many posts went out.
 */
export async function notifySeller({ event, saleId, outcome = null } = {}, { db = prisma, limit = rateLimit } = {}) {
  try {
    if (!SELLER_EVENTS.includes(event) || !saleId) return 0;
    const sale = await db.sale.findUnique({ where: { id: saleId }, select: SALE_SELECT });
    if (!sale) return 0;
    const posts = [
      ...(sale.websiteId ? await websiteEvent(db, sale, event, outcome) : []),
      ...(sale.guildId ? await guildEvent(db, sale, event) : []),
    ];
    let sent = 0;
    for (const { url, message } of posts) if ((await postNotification(url, message, { db, limit })) === "sent") sent += 1;
    return sent;
  } catch (error) {
    console.error("seller notification failed:", error?.message || error);
    return 0;
  }
}

/**
 * For subscription billing on a website: "renewed" or "failed", with the product name, amount and currency, and
 * optionally the buyer's email or Discord id (only ever turned into the anonymous label). Posts when the website has
 * a destination and the "subscriptions" event on. Discord role subscriptions already post through notifyGuild.
 * Never throws; returns whether a post went out.
 */
export async function notifySubscriptionEvent({ websiteId, kind, product, amount, currency, buyer = null } = {}, { db = prisma, limit = rateLimit } = {}) {
  try {
    if (!websiteId || (kind !== "renewed" && kind !== "failed")) return false;
    const website = await db.website.findUnique({ where: { id: websiteId }, select: { id: true, ownerId: true, notifyWebhookUrl: true, notifications: true } });
    if (!website?.notifyWebhookUrl || !websiteNotificationsOf(website.notifications).subscriptions) return false;
    const url = discordWebhookUrl(openSecret("websiteNotifyWebhookUrl", website.id, website.notifyWebhookUrl));
    if (!url) return false;
    const message = notificationMessage(kind === "renewed" ? "subscriptionRenewed" : "subscriptionFailed", {
      product,
      amount: Number(amount) || 0,
      currency: String(currency ?? "").toUpperCase(),
      buyer: buyer ? buyerLabel(website.ownerId, buyer, labelSecret()) : null,
    });
    return (await postNotification(url, message, { db, limit })) === "sent";
  } catch (error) {
    console.error("subscription notification failed:", error?.message || error);
    return false;
  }
}
