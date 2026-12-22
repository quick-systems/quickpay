import { fail } from "@/lib/api";
import { adminAudit, adminSession, isAdminConfigured } from "@/lib/admin-auth";
import { currentQuarter, ewidencjaCsv, inPeriod, parsePeriod } from "@/lib/income";
import { loadIncome } from "@/lib/income-data";

export async function GET(request) {
  if (!isAdminConfigured()) return fail("Not found", 404);
  const session = await adminSession();
  if (!session) return fail("Not found", 404);

  const period = parsePeriod(new URL(request.url).searchParams.get("period"));
  if (!period || period.quarter > currentQuarter()) return fail("period must be a month or quarter so far, like 2026-11 or 2026-Q4");

  let data;
  try {
    data = await loadIncome({ quarter: period.quarter });
  } catch (error) {
    console.error(`income export ${period.id} failed:`, error?.code ?? error?.message ?? error);
    return fail("Stripe did not answer. Nothing was exported.", 502);
  }
  const missing = data.entries.filter((item) => inPeriod(item, period) && item.grosze == null).length;
  if (missing) return fail(`NBP gave no rate for ${missing} ${missing === 1 ? "entry" : "entries"} yet. Try again in a minute.`, 503);

  adminAudit("income_exported", { session: session.tag, period: period.id });
  return new Response(ewidencjaCsv(data.entries, period), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="przychody-${period.id}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
