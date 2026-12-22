import { OVERLAY_TOKEN } from "@/lib/tip-feed";
import { overlayHeaders, overlayOptions, supportersOverlayPage } from "@/lib/overlay-pages";

export async function GET(request, { params }) {
  const { token } = await params;
  if (!OVERLAY_TOKEN.test(token)) return new Response("Not found", { status: 404, headers: overlayHeaders("supporters") });
  const options = overlayOptions(request.nextUrl.searchParams);
  return new Response(supportersOverlayPage({ token, options }), { headers: overlayHeaders("supporters") });
}
