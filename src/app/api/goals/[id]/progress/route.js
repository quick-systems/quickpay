import { goalById, progressOf, publicGoal } from "@/lib/goals";
import { feedHeaders } from "@/lib/overlay-pages";
import { overlayLabels } from "@/lib/tip-i18n";
import { goalLocale } from "@/lib/buyer-locale";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

// The public goal bar on sellers' websites. Only the title and the sums leave this route.
export async function GET(request, { params }) {
  const { id } = await params;
  const goal = await goalById(id);
  if (!goal) return Response.json({ error: true, message: "Unknown goal" }, { status: 404, headers: { ...CORS, ...feedHeaders(60) } });
  // `lang` is the language of the page around the bar, `tag` the one written on the bar's own tag.
  const search = request.nextUrl.searchParams;
  const locale = goalLocale(goal, { shown: search.get("lang"), tag: search.get("tag") });
  return Response.json(
    { error: false, goal: publicGoal(goal, await progressOf(goal)), locale, labels: overlayLabels(locale) },
    { headers: { ...CORS, ...feedHeaders(30) } }
  );
}
