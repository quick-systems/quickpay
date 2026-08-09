import { prisma } from "@/lib/prisma";

export function clientIp(request) {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip") || "unknown";
}

export async function rateLimit(key, { limit = 30, windowMs = 60_000 } = {}) {
  const windowSec = Math.max(1, Math.ceil(windowMs / 1000));
  const window = `${windowSec} seconds`;
  try {
    const rows = await prisma.$queryRaw`
      INSERT INTO "quicksystems"."rate_limits" ("key", "count", "resetAt")
      VALUES (${key}, 1, now() + ${window}::interval)
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE WHEN "rate_limits"."resetAt" < now() THEN 1 ELSE "rate_limits"."count" + 1 END,
        "resetAt" = CASE WHEN "rate_limits"."resetAt" < now() THEN now() + ${window}::interval ELSE "rate_limits"."resetAt" END
      RETURNING "count", "resetAt"`;
    const row = rows?.[0];
    const count = Number(row?.count ?? 1);
    const resetAt = row?.resetAt ? new Date(row.resetAt) : new Date();
    if (count > limit) {
      return { ok: false, retryAfter: Math.max(1, Math.ceil((resetAt.getTime() - Date.now()) / 1000)) };
    }
    return { ok: true, retryAfter: 0 };
  } catch {
    return { ok: true, retryAfter: 0 };
  }
}

export function tooManyRequests(retryAfter, headers = {}) {
  return Response.json(
    { error: true, message: "Too many requests" },
    { status: 429, headers: { ...headers, "Retry-After": String(retryAfter) } }
  );
}
