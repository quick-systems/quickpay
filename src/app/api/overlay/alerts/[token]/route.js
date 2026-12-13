import { prisma } from "@/lib/prisma";
import { alertFeed } from "@/lib/tip-feed";
import { feedHeaders } from "@/lib/overlay-pages";

export async function GET(request, { params }) {
  const { token } = await params;
  const feed = await alertFeed(prisma, token);
  if (!feed) return Response.json({ error: true, message: "Unknown overlay" }, { status: 404, headers: feedHeaders(30) });
  return Response.json({ error: false, ...feed }, { headers: feedHeaders(4) });
}
