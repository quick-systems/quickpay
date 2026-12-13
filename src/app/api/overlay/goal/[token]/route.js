import { goalByOverlayToken, progressOf, publicGoal } from "@/lib/goals";
import { feedHeaders } from "@/lib/overlay-pages";

export async function GET(request, { params }) {
  const { token } = await params;
  const goal = await goalByOverlayToken(token);
  if (!goal) return Response.json({ error: true, message: "Unknown overlay" }, { status: 404, headers: feedHeaders(30) });
  return Response.json({ error: false, goal: publicGoal(goal, await progressOf(goal)) }, { headers: feedHeaders(8) });
}
