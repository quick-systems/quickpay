// Calendar periods for scheduled exports, in the schedule's own time zone. Pure, so it is tested directly.

export const EXPORT_FREQUENCIES = Object.freeze(["daily", "weekly", "monthly"]);
export const EXPORT_TIMEZONES = Object.freeze([
  "UTC",
  "Europe/Warsaw",
  "Europe/London",
  "Europe/Berlin",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "Asia/Tokyo",
  "Australia/Sydney",
]);
// Exports run an hour after their period ends, so payments that finish late are in the file.
export const RUN_DELAY_MS = 60 * 60_000;

const formatters = new Map();
function formatter(timeZone) {
  if (!formatters.has(timeZone)) {
    formatters.set(
      timeZone,
      new Intl.DateTimeFormat("en-US", {
        timeZone,
        hourCycle: "h23",
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
        second: "numeric",
      })
    );
  }
  return formatters.get(timeZone);
}

function parts(date, timeZone) {
  const out = {};
  for (const part of formatter(timeZone).formatToParts(date)) if (part.type !== "literal") out[part.type] = Number(part.value);
  return out;
}

/** How far the zone's wall clock is ahead of UTC at this instant, in ms. */
export function zoneOffset(date, timeZone) {
  const p = parts(date, timeZone);
  const wall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return wall - Math.floor(date.getTime() / 1000) * 1000;
}

/** The instant the zone's clock reads midnight on the given calendar day (months may overflow, as in Date.UTC). */
export function zonedMidnight(year, month, day, timeZone) {
  const guess = Date.UTC(year, month - 1, day);
  let at = guess - zoneOffset(new Date(guess), timeZone);
  const corrected = guess - zoneOffset(new Date(at), timeZone);
  if (corrected !== at) at = corrected;
  return new Date(at);
}

/** The local calendar day an instant falls on in the zone. */
export function zonedDay(date, timeZone) {
  const p = parts(date, timeZone);
  return { year: p.year, month: p.month, day: p.day };
}

/** Start of the period that contains the instant. Weeks start on Monday. */
export function periodStart(frequency, timeZone, at) {
  const { year, month, day } = zonedDay(at, timeZone);
  if (frequency === "monthly") return zonedMidnight(year, month, 1, timeZone);
  if (frequency === "weekly") {
    const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    return zonedMidnight(year, month, day - ((weekday + 6) % 7), timeZone);
  }
  return zonedMidnight(year, month, day, timeZone);
}

/** The start of the period after the one starting at `start`. */
export function nextPeriodStart(frequency, timeZone, start) {
  const { year, month, day } = zonedDay(start, timeZone);
  if (frequency === "monthly") return zonedMidnight(year, month + 1, 1, timeZone);
  if (frequency === "weekly") return zonedMidnight(year, month, day + 7, timeZone);
  return zonedMidnight(year, month, day + 1, timeZone);
}

/** The start of the period before the one starting at `start`. */
export function previousPeriodStart(frequency, timeZone, start) {
  const { year, month, day } = zonedDay(start, timeZone);
  if (frequency === "monthly") return zonedMidnight(year, month - 1, 1, timeZone);
  if (frequency === "weekly") return zonedMidnight(year, month, day - 7, timeZone);
  return zonedMidnight(year, month, day - 1, timeZone);
}

/** When a new schedule first runs: after the period that is under way when it is created. */
export function firstRunAt(frequency, timeZone, now = new Date()) {
  return new Date(nextPeriodStart(frequency, timeZone, periodStart(frequency, timeZone, now)).getTime() + RUN_DELAY_MS);
}

/** The period a run due at `runAt` covers, and when the run after it is due. */
export function periodForRun(frequency, timeZone, runAt) {
  const end = periodStart(frequency, timeZone, new Date(new Date(runAt).getTime() - RUN_DELAY_MS));
  const start = previousPeriodStart(frequency, timeZone, end);
  const nextRunAt = new Date(nextPeriodStart(frequency, timeZone, end).getTime() + RUN_DELAY_MS);
  return { start, end, nextRunAt };
}

export const isExportTimezone = (value) => EXPORT_TIMEZONES.includes(value);
