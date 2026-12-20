import { cronAuthorised } from "@/lib/cron-auth";
import { runJobs } from "@/lib/jobs";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// Every 5 minutes (vercel.json): due webhook retries and scheduled exports, without the clean-up. It keeps the
// retry schedule on time when the bot, whose queue polls also start these runs, is down or restarting. Items
// are claimed with a lease, so this run, the bot-started runs and manual retries never send the same item twice.
export async function GET(request) {
  if (!cronAuthorised(request)) return Response.json({ error: true, message: "Unauthorised" }, { status: 401 });
  const result = await runJobs({ budgetMs: 90_000, maintain: false, source: "cron-5m" });
  return Response.json({ error: false, ...result });
}
