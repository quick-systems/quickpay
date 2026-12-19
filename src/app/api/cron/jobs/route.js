import { createHash, timingSafeEqual } from "node:crypto";

import { runJobs } from "@/lib/jobs";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Vercel Cron sends `Authorization: Bearer $CRON_SECRET`, and only when CRON_SECRET is set.
function authorised(request) {
  const secret = process.env.CRON_SECRET;
  const header = (request.headers.get("authorization") || "").trim();
  if (!secret || !header.startsWith("Bearer ")) return false;
  const a = createHash("sha256").update(header.slice(7).trim()).digest();
  const b = createHash("sha256").update(secret).digest();
  return timingSafeEqual(a, b);
}

export async function GET(request) {
  if (!authorised(request)) return Response.json({ error: true, message: "Unauthorised" }, { status: 401 });
  const result = await runJobs({ budgetMs: 240_000, maintain: true });
  return Response.json({ error: false, ...result });
}
