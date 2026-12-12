import { prisma } from "@/lib/prisma";
import { NOTICE_TEXT, payoutNotice } from "@/lib/notice-i18n";

export const NOTICES_PER_POLL = 20;
export const MAX_NOTICE_ATTEMPTS = 10;
const RETRY_BASE_MS = 60_000;
const RETRY_MAX_MS = 6 * 60 * 60_000;
const TITLE_MAX = 100;
const BODY_MAX = 1500;

export const noticeRetryAt = (attempts, now = new Date()) =>
  new Date(now.getTime() + Math.min(RETRY_BASE_MS * 2 ** Math.max(0, attempts), RETRY_MAX_MS));

const NOTICES_PER_RECIPIENT = 3;
const NOTICE_SCAN = 100;
const NOTICE_SCAN_ROUNDS = 4;
const NOTICE_SELECT = { id: true, discordUserId: true, kind: true, title: true, body: true, createdAt: true };

const byAge = (a, b) => new Date(a.createdAt) - new Date(b.createdAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export async function dueNotices(now = new Date()) {
  const due = {
    sentAt: null,
    attempts: { lt: MAX_NOTICE_ATTEMPTS },
    OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }],
  };
  const perRecipient = new Map();
  const picked = [];
  const spare = [];
  const seen = [];
  for (let round = 0; round < NOTICE_SCAN_ROUNDS && picked.length < NOTICES_PER_POLL; round += 1) {
    const full = [...perRecipient].filter(([, used]) => used >= NOTICES_PER_RECIPIENT).map(([id]) => id);
    const rows = await prisma.userNotice.findMany({
      where: {
        ...due,
        ...(full.length ? { discordUserId: { notIn: full } } : {}),
        ...(seen.length ? { id: { notIn: seen } } : {}),
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: NOTICE_SCAN,
      select: NOTICE_SELECT,
    });
    for (const row of rows) {
      seen.push(row.id);
      const used = perRecipient.get(row.discordUserId) ?? 0;
      if (used < NOTICES_PER_RECIPIENT && picked.length < NOTICES_PER_POLL) {
        perRecipient.set(row.discordUserId, used + 1);
        picked.push(row);
      } else {
        spare.push(row);
      }
    }
    if (rows.length < NOTICE_SCAN) break;
  }
  for (const row of spare) {
    if (picked.length >= NOTICES_PER_POLL) break;
    picked.push(row);
  }
  return localiseLegacyNotices(picked.sort(byAge));
}

// Account deletion (a SQL function) writes the "handover declined/expired" DMs in English, together
// with a payout event carrying the same timestamp. That event names the server, so the DM can be
// sent in the server's language like every other payout DM.
const LEGACY = {
  payouts_offer_declined: { type: "declined", action: "decline" },
  payouts_offer_expired: { type: "expired", action: "expire" },
};

function englishServer(type, body) {
  const [before, after] = NOTICE_TEXT.en[`${type}.body`].split("{server}");
  if (typeof body !== "string" || !body.startsWith(before) || !body.endsWith(after)) return null;
  const name = body.slice(before.length, body.length - after.length);
  return name === NOTICE_TEXT.en.serverFallback ? "" : name;
}

async function localiseLegacyNotices(rows) {
  for (const row of rows) {
    const legacy = LEGACY[row.kind];
    if (!legacy || row.title !== NOTICE_TEXT.en[`${legacy.type}.title`]) continue;
    const name = englishServer(legacy.type, row.body);
    if (name === null) continue;
    try {
      const account = await prisma.account.findFirst({
        where: { provider: "discord", providerAccountId: row.discordUserId },
        select: { userId: true },
      });
      if (!account) continue;
      const event = await prisma.guildPayoutEvent.findFirst({
        where: { action: legacy.action, fromUserId: account.userId, createdAt: row.createdAt },
        select: { guildId: true },
      });
      if (!event) continue;
      const guild = await prisma.guild.findUnique({ where: { id: event.guildId }, select: { locale: true } });
      if (!guild?.locale || guild.locale === "en") continue;
      const localised = payoutNotice(legacy.type, name, guild.locale);
      row.title = localised.title;
      row.body = localised.body;
    } catch (error) {
      console.error(`could not localise notice ${row.id}:`, error?.message || error);
    }
  }
  return rows;
}

export function plainServerName(name) {
  if (typeof name !== "string") return "";
  return name
    .replace(/<[@#][!&]?\d+>/g, "")
    .replace(/(?:https?:\/\/|www\.)\S+/gi, "")
    .replace(/[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}(?:\/\S*)?/gi, "")
    .replace(/[@<>[\]()`*_~|\\]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
}

export async function discordIdsFor(userIds, db = prisma) {
  const ids = [...new Set(userIds.filter((id) => typeof id === "string" && id))];
  if (!ids.length) return new Map();
  const accounts = await db.account.findMany({
    where: { provider: "discord", userId: { in: ids } },
    select: { userId: true, providerAccountId: true },
  });
  return new Map(accounts.map((account) => [account.userId, account.providerAccountId]));
}

export async function enqueueNotices(db, notices) {
  for (const notice of notices) {
    if (!notice?.discordUserId) continue;
    const data = {
      discordUserId: notice.discordUserId,
      kind: notice.kind,
      title: String(notice.title).slice(0, TITLE_MAX),
      body: String(notice.body).slice(0, BODY_MAX),
    };
    const pending = await db.userNotice.findFirst({
      where: { ...data, sentAt: null, attempts: { lt: MAX_NOTICE_ATTEMPTS } },
      select: { id: true },
    });
    if (pending) continue;
    await db.userNotice.create({ data });
  }
}
