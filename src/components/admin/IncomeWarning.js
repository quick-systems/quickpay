import { Notice } from "@/components/ui/controls";
import { WARNING_PERCENT, formatPln } from "@/lib/income";

export const quarterLabel = (quarter) => `${quarter.slice(5)} ${quarter.slice(0, 4)}`;

const longDay = (day) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export function usedPercent(summary) {
  if (!summary.limit) return 0;
  return (summary.quarter.net / summary.limit.grosze) * 100;
}

/** The limit warning for a quarter at 80% and at 100%, or nothing below 80%. */
export default function IncomeWarning({ summary, action }) {
  const { level, limit, quarter, crossedOn } = summary;
  const label = quarterLabel(quarter.quarter);
  const consequence = "Past the limit the activity counts as a registered business from that day, and the CEIDG application is due within 7 days.";

  if (level === "warning") {
    return (
      <Notice tone="warning" title={`${label} income is at ${Math.floor(usedPercent(summary))}% of the quarterly limit`} action={action}>
        {formatPln(limit.grosze - quarter.net)} left this quarter. The warning starts at {WARNING_PERCENT}%. {consequence}
      </Notice>
    );
  }
  if (level === "reached") {
    return (
      <Notice tone="danger" title={`${label} income has reached the quarterly limit`} action={action}>
        Any more income this quarter goes over {formatPln(limit.grosze)}. {consequence}
      </Notice>
    );
  }
  if (level === "over") {
    return (
      <Notice
        tone="danger"
        title={`${label} income is over the quarterly limit${crossedOn ? ` since ${longDay(crossedOn)}` : ""}`}
        action={action}
      >
        {formatPln(quarter.net)} against a limit of {formatPln(limit.grosze)}. {consequence}
      </Notice>
    );
  }
  return null;
}
