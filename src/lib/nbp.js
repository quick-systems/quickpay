// NBP table A average rates, used to convert income in other currencies to PLN.
// Rule: the rate of the last business day before the day the income arose (art. 11a ust. 1 ustawy o PIT).
export const NBP_API = "https://api.nbp.pl/api/exchangerates/rates";
export const NBP_TIME_ZONE = "Europe/Warsaw";

const DAY_MS = 86_400_000;
const MAX_STEPS = 10;
const RANGE_DAYS = 90;
const TIMEOUT_MS = 8_000;
const OUTAGE_PAUSE_MS = 60_000;

export class NbpUnavailableError extends Error {
  constructor(message) {
    super(message);
    this.name = "NbpUnavailableError";
  }
}

const pad = (value) => String(value).padStart(2, "0");
const toDay = (date) => date.toISOString().slice(0, 10);
const fromDay = (day) => new Date(`${day}T00:00:00Z`);
export const addDays = (day, count) => toDay(new Date(fromDay(day).getTime() + count * DAY_MS));

const DAY_FORMAT = new Intl.DateTimeFormat("en-GB", { timeZone: NBP_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

/** The calendar day of an instant in Warsaw, as YYYY-MM-DD. */
export function warsawDay(instant) {
  const parts = Object.fromEntries(DAY_FORMAT.formatToParts(new Date(instant)).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function easterSunday(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${pad(month)}-${pad(day)}`;
}

const holidayYears = new Map();

/** Polish public holidays (ustawa o dniach wolnych od pracy), including 24 December from 2025. */
export function polishHolidays(year) {
  if (holidayYears.has(year)) return holidayYears.get(year);
  const fixed = ["01-01", "01-06", "05-01", "05-03", "08-15", "11-01", "11-11", "12-25", "12-26"];
  if (year >= 2025) fixed.push("12-24");
  const easter = easterSunday(year);
  const days = new Set([
    ...fixed.map((day) => `${year}-${day}`),
    easter,
    addDays(easter, 1),
    addDays(easter, 49),
    addDays(easter, 60),
  ]);
  holidayYears.set(year, days);
  return days;
}

export function isBusinessDay(day) {
  const weekday = fromDay(day).getUTCDay();
  if (weekday === 0 || weekday === 6) return false;
  return !polishHolidays(Number(day.slice(0, 4))).has(day);
}

/** The last Polish business day strictly before `day`. */
export function businessDayBefore(day) {
  let candidate = addDays(day, -1);
  while (!isBusinessDay(candidate)) candidate = addDays(candidate, -1);
  return candidate;
}

// A published table never changes, and a business day in the past without a table never gets one,
// so both answers stay in memory for the life of the instance.
const known = new Map();
const pending = new Map();
let outageUntil = 0;
let outageReason = "";

export function clearNbpCache() {
  known.clear();
  pending.clear();
  outageUntil = 0;
}

function outage(reason) {
  outageUntil = Date.now() + OUTAGE_PAUSE_MS;
  outageReason = reason;
  return new NbpUnavailableError(reason);
}

const defaultFetch = (...args) => fetch(...args);

// JSON drops trailing zeros, so 4.2830 arrives as 4.283; NBP publishes at least four decimals.
function plainDecimal(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return null;
  const text = /e/i.test(String(value)) ? number.toFixed(10).replace(/0+$/, "") : String(value);
  const [whole, fraction = ""] = text.split(".");
  return `${whole}.${fraction.padEnd(4, "0")}`;
}

function rateOf(row) {
  const rate = plainDecimal(row?.mid);
  if (!rate || typeof row?.no !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(String(row?.effectiveDate))) return null;
  return { rate, table: row.no, date: row.effectiveDate };
}

async function request(url, fetcher) {
  if (Date.now() < outageUntil) throw new NbpUnavailableError(outageReason);
  let response;
  try {
    response = await fetcher(url, {
      headers: { Accept: "application/json" },
      cache: "force-cache",
      ...(typeof globalThis.AbortSignal?.timeout === "function" ? { signal: globalThis.AbortSignal.timeout(TIMEOUT_MS) } : {}),
    });
  } catch (error) {
    throw outage(`NBP did not answer: ${error?.message ?? error}`);
  }
  if (response.status === 404) return null;
  if (!response.ok) throw outage(`NBP answered ${response.status}`);
  try {
    return await response.json();
  } catch {
    throw new NbpUnavailableError("NBP sent an answer that is not JSON");
  }
}

function tableOn(code, day, fetcher) {
  const key = `${code}:${day}`;
  if (known.has(key)) return Promise.resolve(known.get(key));
  if (!pending.has(key)) {
    const lookup = request(`${NBP_API}/a/${code.toLowerCase()}/${day}/?format=json`, fetcher)
      .then((body) => {
        const found = body ? rateOf(body.rates?.[0]) : null;
        if (body && !found) throw new NbpUnavailableError("NBP sent a rate in an unexpected shape");
        known.set(key, found);
        return found;
      })
      .finally(() => pending.delete(key));
    pending.set(key, lookup);
  }
  return pending.get(key);
}

/**
 * The table A average rate for income in `currency` that arose on `incomeDay` (Warsaw, YYYY-MM-DD).
 * Starts at the last business day before it and steps back while NBP has no table for the day.
 */
export async function nbpRate(currency, incomeDay, { fetcher = defaultFetch, maxSteps = MAX_STEPS } = {}) {
  const code = String(currency).toUpperCase();
  let day = businessDayBefore(incomeDay);
  for (let step = 0; step < maxSteps; step += 1) {
    const found = await tableOn(code, day, fetcher);
    if (found) return found;
    day = businessDayBefore(day);
  }
  throw new NbpUnavailableError(`NBP table A has no ${code} rate in the ${maxSteps} business days before ${incomeDay}`);
}

/**
 * Loads every table A rate of `currency` between two days in a few requests and remembers which
 * business days had no table, so the day by day lookups that follow need no further requests.
 * `to` must be before today in Warsaw. Errors are left to the day by day lookups.
 */
export async function prefetchRates(currency, from, to, { fetcher = defaultFetch } = {}) {
  const code = String(currency).toUpperCase();
  for (let start = from; start <= to; start = addDays(start, RANGE_DAYS + 1)) {
    const end = addDays(start, RANGE_DAYS) < to ? addDays(start, RANGE_DAYS) : to;
    let body;
    try {
      body = await request(`${NBP_API}/a/${code.toLowerCase()}/${start}/${end}/?format=json`, fetcher);
    } catch {
      return;
    }
    if (!body) continue;
    const found = new Map();
    for (const row of body.rates ?? []) {
      const rate = rateOf(row);
      if (rate) found.set(rate.date, rate);
    }
    if (!found.size) continue;
    for (let day = start; day <= end; day = addDays(day, 1)) {
      if (found.has(day)) known.set(`${code}:${day}`, found.get(day));
      else if (isBusinessDay(day)) known.set(`${code}:${day}`, null);
    }
  }
}
