import { createHash, timingSafeEqual } from "node:crypto";

import { prisma } from "@/lib/prisma";
import { getStripe, isStripeConfigured } from "@/lib/stripe";
import { issueFeeDocuments } from "@/lib/platform-fees";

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
  if (!isStripeConfigured()) return Response.json({ error: true, message: "Payments are not configured" }, { status: 503 });

  try {
    const result = await issueFeeDocuments({ stripe: getStripe(), prisma });
    if (!result.complete) console.warn("platform fee documents not finished, the next run continues:", JSON.stringify(result));
    return Response.json({ error: false, ...result });
  } catch (error) {
    console.error("platform fee documents failed:", error);
    return Response.json({ error: true, message: "Platform fee documents failed" }, { status: 502 });
  }
}
