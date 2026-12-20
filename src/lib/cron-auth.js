import { createHash, timingSafeEqual } from "node:crypto";

// Vercel Cron sends `Authorization: Bearer $CRON_SECRET`, and only when CRON_SECRET is set. Without the secret
// every request is refused, so a missing setting can never open the cron routes.
export function cronAuthorised(request, secret = process.env.CRON_SECRET) {
  const header = (request.headers.get("authorization") || "").trim();
  if (!secret || !header.startsWith("Bearer ")) return false;
  const a = createHash("sha256").update(header.slice(7).trim()).digest();
  const b = createHash("sha256").update(secret).digest();
  return timingSafeEqual(a, b);
}
