import { MAX_REPORT_BYTES, parseCspReports } from "@/lib/csp-report";

// Receives Content-Security-Policy-Report-Only violations, so the policy can be checked against real traffic
// before it is enforced. Nothing is stored: a short summary goes to the function log, at most LOG_LIMIT lines per
// minute per instance, so a flood of reports cannot flood the logs or cost a database write.
const LOG_LIMIT = 30;
let windowStart = 0;
let logged = 0;

export async function POST(request) {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_REPORT_BYTES) return new Response(null, { status: 413 });

  const text = await request.text().catch(() => "");
  const now = Date.now();
  if (now - windowStart > 60_000) {
    windowStart = now;
    logged = 0;
  }
  for (const report of parseCspReports(text)) {
    if (logged >= LOG_LIMIT) break;
    logged += 1;
    console.warn("[csp-report]", JSON.stringify(report));
  }
  return new Response(null, { status: 204 });
}
