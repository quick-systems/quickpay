import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { assertGuildManager } from "@/lib/guilds";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { planThemeAction } from "@/lib/theme-store";
import { BOT_MAX_VARIANTS, BOT_PRESETS, BOT_TEXTS, DEFAULT_BOT_THEME, sanitizeBotTheme, sanitizeBotVariants, storedBotTheme } from "@/lib/bot-theme";

export const dynamic = "force-dynamic";

const SELECT = { id: true, name: true, botTheme: true, botThemeDraft: true, botThemeVariants: true, botThemePublishedAt: true };

async function managed(id, userId) {
  if (typeof id !== "string" || !/^\d{5,25}$/.test(id)) return null;
  const guild = await assertGuildManager(id, userId);
  if (!guild) return null;
  return prisma.guild.findUnique({ where: { id }, select: SELECT });
}

function view(row) {
  return {
    guild: { id: row.id, name: row.name ?? null },
    published: storedBotTheme(row.botTheme),
    draft: storedBotTheme(row.botThemeDraft),
    publishedAt: row.botThemePublishedAt ?? null,
    variants: sanitizeBotVariants(row.botThemeVariants),
    presets: BOT_PRESETS,
    defaults: DEFAULT_BOT_THEME,
    texts: BOT_TEXTS,
  };
}

export async function GET(_request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);
  const { id } = await params;
  const row = await managed(id, session.user.id);
  if (!row) return fail("Unknown server", 404);
  return ok(view(row));
}

export async function POST(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);
  const limit = await rateLimit(`bot-theme:${session.user.id}`, { limit: 60, windowMs: 60_000 });
  if (!limit.ok) return tooManyRequests(limit.retryAfter);
  const { id } = await params;
  const row = await managed(id, session.user.id);
  if (!row) return fail("Unknown server", 404);

  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > 64 * 1024) return fail("Request body is too large", 413);
  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  const plan = planThemeAction(body, {
    current: { draft: row.botThemeDraft, published: row.botTheme, variants: row.botThemeVariants },
    sanitize: sanitizeBotTheme,
    sanitizeVariants: sanitizeBotVariants,
    maxVariants: BOT_MAX_VARIANTS,
  });
  if (plan.status) return Response.json({ error: true, message: plan.message, errors: plan.errors ?? [] }, { status: plan.status });

  const data = {};
  if ("draft" in plan.data) data.botThemeDraft = plan.data.draft ?? null;
  if ("published" in plan.data) data.botTheme = plan.data.published;
  if ("publishedAt" in plan.data) data.botThemePublishedAt = plan.data.publishedAt;
  if ("variants" in plan.data) data.botThemeVariants = plan.data.variants;
  const saved = await prisma.guild.update({ where: { id: row.id }, data, select: SELECT });
  return ok(view(saved));
}
