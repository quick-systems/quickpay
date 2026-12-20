import { cronAuthorised } from "@/lib/cron-auth";
import { prisma } from "@/lib/prisma";
import { getStripe, isStripeConfigured } from "@/lib/stripe";
import { issueFeeDocuments } from "@/lib/platform-fees";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request) {
  if (!cronAuthorised(request)) return Response.json({ error: true, message: "Unauthorised" }, { status: 401 });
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
