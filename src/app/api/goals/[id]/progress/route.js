import { goalById, progressOf, publicGoal } from "@/lib/goals";
import { feedHeaders } from "@/lib/overlay-pages";
import { overlayLabels } from "@/lib/tip-i18n";
import { normaliseLocale } from "@/lib/locales";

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
  const locale = normaliseLocale(request.nextUrl.searchParams.get("lang"));
  return Response.json(
    { error: false, goal: publicGoal(goal, await progressOf(goal)), locale, labels: overlayLabels(locale) },
    { headers: { ...CORS, ...feedHeaders(30) } }
  );
}
