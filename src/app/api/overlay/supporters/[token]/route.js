import { prisma } from "@/lib/prisma";
import { supportersFeed } from "@/lib/tip-feed";
import { feedHeaders } from "@/lib/overlay-pages";

// Polled by the supporters overlay. The CDN answers repeat polls for a few seconds, which is the rate limit for
// these public, token-addressed feeds.
export async function GET(request, { params }) {
  const { token } = await params;
  const feed = await supportersFeed(prisma, token);
  if (!feed) return Response.json({ error: true, message: "Unknown overlay" }, { status: 404, headers: feedHeaders(30) });
  return Response.json({ error: false, ...feed }, { headers: feedHeaders(8) });
}
