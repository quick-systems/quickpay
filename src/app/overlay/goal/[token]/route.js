import { OVERLAY_TOKEN } from "@/lib/tip-feed";
import { OVERLAY_HEADERS, goalOverlayPage, overlayOptions } from "@/lib/overlay-pages";

export async function GET(request, { params }) {
  const { token } = await params;
  if (!OVERLAY_TOKEN.test(token)) return new Response("Not found", { status: 404, headers: OVERLAY_HEADERS });
  const options = overlayOptions(request.nextUrl.searchParams);
  return new Response(goalOverlayPage({ token, options: { ...options, preview: false } }), { headers: OVERLAY_HEADERS });
}
