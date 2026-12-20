import { cronAuthorised } from "@/lib/cron-auth";
import { runJobs } from "@/lib/jobs";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Daily (vercel.json): a long run of due work plus the clean-up of old history, exports and team data. Due
// webhook retries and exports also run every 5 minutes from /api/cron/retries and after the bot's queue polls;
// this run is the fallback that catches anything those missed.
export async function GET(request) {
  if (!cronAuthorised(request)) return Response.json({ error: true, message: "Unauthorised" }, { status: 401 });
  const result = await runJobs({ budgetMs: 240_000, maintain: true, source: "cron-daily" });
  return Response.json({ error: false, ...result });
}
