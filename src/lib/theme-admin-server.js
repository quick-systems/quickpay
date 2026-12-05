import { getServerSession } from "next-auth";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { sameOrigin } from "@/lib/same-origin";
import { requireThemeAdmin } from "@/lib/theme-admin";
import { githubAppConfig, githubWriter } from "@/lib/theme-github-app";
import { REVIEW_LIMITS, githubReader, themesRepo } from "@/lib/theme-review";

export const ADMIN_APP = "quickpay";

export const adminOk = (data, status = 200) => Response.json({ error: false, ...data }, { status });

export const adminFail = (message, status = 400, extra = {}) => Response.json({ error: true, message, ...extra }, { status });

export async function themeAdminRequest(request, { mutation = false } = {}) {
  if (mutation && !sameOrigin(request)) return { error: adminFail("Cross-site request blocked", 403) };
  const session = await getServerSession(authOptions);
  const result = await requireThemeAdmin(session, { prisma });
  if (!result.admin) return { error: adminFail(result.message, result.status) };
  if (mutation) {
    const limit = await rateLimit(`theme-admin:${result.admin.id}`, { limit: 60, windowMs: 600_000, failClosed: true });
    if (!limit.ok) {
      return {
        error: Response.json(
          { error: true, message: "Too many admin actions. Try again shortly." },
          { status: 429, headers: { "Retry-After": String(limit.retryAfter || 60) } }
        ),
      };
    }
  }
  return { admin: result.admin, prisma, app: ADMIN_APP };
}

export function themeMergeConfigured(env = process.env) {
  return Boolean(githubAppConfig(env) && themesRepo(env));
}

export function themeAdminGithub({ write = false } = {}) {
  const repo = themesRepo();
  const reader = githubReader({ token: String(process.env.GITHUB_TOKEN ?? "").trim() || null });
  if (!write) return { reader, repo };
  const config = githubAppConfig();
  return { reader, repo, writer: config && repo ? githubWriter({ config, repo }) : null };
}

export async function readAdminBody(request) {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > REVIEW_LIMITS.bodyBytes) return { error: adminFail("Request body is too large", 413) };
  let text;
  try {
    text = await request.text();
  } catch {
    return { error: adminFail("Invalid request body", 400) };
  }
  if (new TextEncoder().encode(text).length > REVIEW_LIMITS.bodyBytes) return { error: adminFail("Request body is too large", 413) };
  try {
    return { body: JSON.parse(text) };
  } catch {
    return { error: adminFail("Body must be JSON", 400) };
  }
}
