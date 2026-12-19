import { apiWorkspace } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { planThemeAction } from "@/lib/theme-store";
import {
  CHECKOUT_LIMITS,
  CHECKOUT_PRESETS,
  DEFAULT_CHECKOUT_THEME,
  MAX_VARIANTS,
  checkoutWarnings,
  sanitizeCheckoutTheme,
  sanitizeVariants,
  storedCheckoutTheme,
} from "@/lib/checkout-theme";

export const dynamic = "force-dynamic";

const SELECT = { id: true, domain: true, checkoutTheme: true, checkoutThemeDraft: true, checkoutThemeVariants: true, checkoutThemePublishedAt: true };

async function owned(id, userId) {
  if (typeof id !== "string" || id.length > 64) return null;
  return prisma.website.findFirst({ where: { id, ownerId: userId }, select: SELECT });
}

function view(row) {
  const published = storedCheckoutTheme(row.checkoutTheme);
  const draft = storedCheckoutTheme(row.checkoutThemeDraft);
  return {
    website: { id: row.id, domain: row.domain },
    published,
    draft,
    publishedAt: row.checkoutThemePublishedAt ?? null,
    variants: sanitizeVariants(row.checkoutThemeVariants),
    presets: CHECKOUT_PRESETS,
    defaults: DEFAULT_CHECKOUT_THEME,
    warnings: checkoutWarnings(draft ?? published ?? DEFAULT_CHECKOUT_THEME),
  };
}

export async function GET(_request, { params }) {
  const workspace = await apiWorkspace("websites.manage");
  if (workspace.response) return workspace.response;
  const { id } = await params;
  const row = await owned(id, workspace.sellerId);
  if (!row) return fail("Unknown website", 404);
  return ok(view(row));
}

export async function POST(request, { params }) {
  const workspace = await apiWorkspace("websites.manage");
  if (workspace.response) return workspace.response;
  const limit = await rateLimit(`checkout-theme:${workspace.sellerId}`, { limit: 60, windowMs: 60_000 });
  if (!limit.ok) return tooManyRequests(limit.retryAfter);
  const { id } = await params;
  const row = await owned(id, workspace.sellerId);
  if (!row) return fail("Unknown website", 404);

  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > 64 * 1024) return fail("Request body is too large", 413);
  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  const plan = planThemeAction(body, {
    current: { draft: row.checkoutThemeDraft, published: row.checkoutTheme, variants: row.checkoutThemeVariants },
    sanitize: sanitizeCheckoutTheme,
    sanitizeVariants,
    maxVariants: MAX_VARIANTS,
    nameMax: CHECKOUT_LIMITS.variantName,
  });
  if (plan.status) return Response.json({ error: true, message: plan.message, errors: plan.errors ?? [] }, { status: plan.status });

  const data = {};
  if ("draft" in plan.data) data.checkoutThemeDraft = plan.data.draft ?? null;
  if ("published" in plan.data) data.checkoutTheme = plan.data.published;
  if ("publishedAt" in plan.data) data.checkoutThemePublishedAt = plan.data.publishedAt;
  if ("variants" in plan.data) data.checkoutThemeVariants = plan.data.variants;
  const saved = await prisma.website.update({ where: { id: row.id }, data, select: SELECT });
  return ok(view(saved));
}
