import { goalLocale } from "@/lib/buyer-locale";
import { goalByOverlayToken } from "@/lib/goals";
import { OVERLAY_TOKEN } from "@/lib/tip-feed";
import { goalOverlayPage, overlayHeaders, overlayOptions } from "@/lib/overlay-pages";

export async function GET(request, { params }) {
  const { token } = await params;
  if (!OVERLAY_TOKEN.test(token)) return new Response("Not found", { status: 404, headers: overlayHeaders("goal") });
  const search = request.nextUrl.searchParams;
  const options = overlayOptions(search);
  // The overlay opens even when the database does not answer; its feed keeps trying.
  const goal = await goalByOverlayToken(token).catch(() => null);
  const locale = goalLocale(goal, { shown: search.get("lang") });
  return new Response(goalOverlayPage({ token, options: { ...options, locale, preview: false } }), { headers: overlayHeaders("goal") });
}
