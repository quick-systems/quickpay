import Link from "next/link";

import IncomeWarning, { quarterLabel, usedPercent } from "@/components/admin/IncomeWarning";
import { Badge, Notice } from "@/components/ui/controls";
import { ErrorState, PageHeader, Panel, Section } from "@/components/dash/ui";
import { buttonClass, labelClass, panelClass, segmentClass, segmentGroupClass, tableHeadClass, textLinkClass } from "@/components/ui/styles";
import { APP_LABELS, KIND_LABELS, LIMIT_PERCENT, formatOriginal, formatPln, inPeriod, parsePeriod } from "@/lib/income";

const TH = `px-5 py-3 ${tableHeadClass}`;
const TD = "whitespace-nowrap px-5 py-3";

const Table = ({ minWidth, head, children, right = 2 }) => (
  <div className={`${panelClass} qp-scroll overflow-x-auto`}>
    <table className={`w-full text-left text-sm ${minWidth}`}>
      <thead className="border-b border-white/10 bg-white/[0.03]">
        <tr>
          {head.map((cell, index) => (
            <th key={cell || index} scope="col" className={`${TH} ${index >= head.length - right ? "text-right" : ""}`}>
              {cell}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-white/5">{children}</tbody>
    </table>
  </div>
);

const pageHref = (period) => `/admin/income?period=${period}`;
const csvHref = (period) => `/api/admin/income/export?period=${period}`;

const monthName = (month, style = "long") =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: style, year: style === "long" ? "numeric" : undefined, timeZone: "UTC" });

const shortDay = (day) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

const when = (value) =>
  new Date(value).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Warsaw" });

const KIND_TONES = { subscription: "accent", platform_fee: "neutral", fee_refund: "danger", credit_note: "danger" };

function PeriodNav({ period, latest }) {
  const year = period.year;
  const latestYear = Number(latest.slice(0, 4));
  const quarters = [1, 2, 3, 4].map((number) => `${year}-Q${number}`);
  const shift = (offset) => {
    const target = `${year + offset}-Q${period.quarter.slice(-1)}`;
    return target > latest ? latest : target;
  };
  const arrow = (offset, label, enabled) =>
    enabled ? (
      <Link href={pageHref(shift(offset))} aria-label={label} className={segmentClass(false)}>
        {offset < 0 ? "‹" : "›"}
      </Link>
    ) : (
      <span aria-hidden="true" className={`${segmentClass(false)} pointer-events-none opacity-30`}>
        {offset < 0 ? "‹" : "›"}
      </span>
    );

  return (
    <nav aria-label="Period" className="qp-dash-enter flex flex-wrap items-center gap-3">
      <div className={segmentGroupClass}>
        {arrow(-1, `${year - 1}`, year > 2025)}
        <span className="flex items-center px-2 font-mono text-xs font-bold tabular-nums text-white">{year}</span>
        {arrow(1, `${year + 1}`, year < latestYear)}
      </div>
      <div className={segmentGroupClass}>
        {quarters.map((quarter) =>
          quarter > latest ? (
            <span key={quarter} className={`${segmentClass(false)} pointer-events-none opacity-30`}>
              {quarter.slice(5)}
            </span>
          ) : (
            <Link
              key={quarter}
              href={pageHref(quarter)}
              aria-current={period.quarter === quarter && period.kind === "quarter" ? "page" : undefined}
              className={segmentClass(period.quarter === quarter && period.kind === "quarter")}
            >
              {quarter.slice(5)}
            </Link>
          )
        )}
      </div>
      <div className={segmentGroupClass}>
        <Link
          href={pageHref(period.quarter)}
          aria-current={period.kind === "quarter" ? "page" : undefined}
          className={segmentClass(period.kind === "quarter")}
        >
          All months
        </Link>
        {parsePeriod(period.quarter).months.map((month) => (
          <Link
            key={month}
            href={pageHref(month)}
            aria-current={period.id === month ? "page" : undefined}
            className={segmentClass(period.id === month)}
          >
            {monthName(month, "short")}
          </Link>
        ))}
      </div>
    </nav>
  );
}

const BAR_TONES = { ok: "bg-[#b66dff]", warning: "bg-amber-300", reached: "bg-red-400", over: "bg-red-400" };
const VALUE_TONES = { ok: "text-white", warning: "text-amber-300", reached: "text-red-300", over: "text-red-300" };
const PANEL_TONES = { ok: "default", warning: "warning", reached: "danger", over: "danger" };

function LimitPanel({ summary, year }) {
  const { limit, quarter, level } = summary;
  if (!limit) {
    return (
      <Panel label={quarterLabel(quarter.quarter).toUpperCase()} title={formatPln(quarter.net)}>
        <p className="mt-3 text-sm font-medium text-white/50">
          {year < 2026
            ? "No quarterly limit before 2026. Until the end of 2025 the limit was monthly, 75% of the minimum wage."
            : `No minimum wage is set for ${year}. Set MINIMUM_WAGE_${year} in PLN to track the limit.`}
        </p>
      </Panel>
    );
  }
  const percent = usedPercent(summary);
  const left = limit.grosze - quarter.net;
  return (
    <Panel tone={PANEL_TONES[level]} label={`${quarterLabel(quarter.quarter).toUpperCase()} · NET INCOME`}>
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <p className={`text-3xl font-black tabular-nums ${VALUE_TONES[level]}`}>{formatPln(quarter.net)}</p>
        <p className="text-sm font-medium tabular-nums text-white/50">of {formatPln(limit.grosze)}</p>
      </div>
      <div
        className="mt-4 h-2 overflow-hidden rounded-full bg-white/10"
        role="progressbar"
        aria-label={`${quarterLabel(quarter.quarter)} income against the limit`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.max(0, Math.min(100, Math.round(percent)))}
        aria-valuetext={`${percent.toFixed(1)}% of the limit`}
      >
        <div className={`h-full rounded-full ${BAR_TONES[level]}`} style={{ width: `${Math.max(0, Math.min(100, percent))}%` }} />
      </div>
      <div className="mt-3 flex flex-wrap justify-between gap-x-6 gap-y-1 text-xs font-medium tabular-nums text-white/50">
        <span>{percent.toFixed(1)}% used</span>
        <span>{left >= 0 ? `${formatPln(left)} left` : `${formatPln(-left)} over`}</span>
      </div>
      <p className="mt-4 text-xs font-medium text-white/40">
        {LIMIT_PERCENT}% of the {year} minimum wage of {formatPln(limit.wageGrosze)} ({limit.source}).
        {quarter.missing ? ` ${quarter.missing} ${quarter.missing === 1 ? "entry is" : "entries are"} left out until NBP gives a rate.` : ""}
      </p>
    </Panel>
  );
}

const amountTone = (grosze) => (grosze < 0 ? "text-white/50" : "text-white");

function Totals({ summary, period }) {
  const row = (key, label, totals, { bold = false, csv, active = false } = {}) => (
    <tr key={key} className={active ? "bg-white/[0.03]" : undefined}>
      <td className={`${TD} ${bold ? "font-bold text-white" : "text-white/80"}`}>{label}</td>
      <td className={`${TD} tabular-nums text-white/60`}>{totals.count}</td>
      <td className={`${TD} tabular-nums text-white/60`}>{formatPln(totals.income)}</td>
      <td className={`${TD} tabular-nums text-white/60`}>{formatPln(totals.deductions)}</td>
      <td className={`${TD} text-right font-bold tabular-nums ${amountTone(totals.net)}`}>
        {formatPln(totals.net)}
        {totals.missing ? <span className="ml-2 align-middle"><Badge tone="warning">{totals.missing} without rate</Badge></span> : null}
      </td>
      <td className={`${TD} text-right`}>
        {totals.count ? (
          <a href={csvHref(csv)} className={`${textLinkClass} text-xs`}>
            CSV
          </a>
        ) : (
          <span className="text-xs font-medium text-white/30">None</span>
        )}
      </td>
    </tr>
  );
  return (
    <Table minWidth="min-w-[720px]" head={["PERIOD", "ENTRIES", "INCOME", "REFUNDS AND CREDIT NOTES", "NET", "EXPORT"]}>
      {summary.months.map((month) => row(month.month, monthName(month.month), month, { csv: month.month, active: period.id === month.month }))}
      {row("quarter", `${quarterLabel(summary.quarter.quarter)} total`, summary.quarter, { bold: true, csv: summary.quarter.quarter })}
    </Table>
  );
}

function detail(item) {
  if (item.kind === "subscription") return item.plan ? `${item.plan} plan` : "Plan sold before Network";
  if (item.kind === "fee_refund") return `Refund of ${item.related}`;
  if (item.kind === "credit_note") return item.related ? `For invoice ${item.related}` : null;
  return null;
}

function RateCell({ item }) {
  if (item.currency === "PLN") return <span className="text-xs font-medium text-white/35">No conversion</span>;
  if (!item.rate) return <Badge tone="warning">No rate yet</Badge>;
  return (
    <span className="flex flex-col items-end">
      <span className="font-mono tabular-nums text-white/70">{item.rate.rate}</span>
      <span className="font-mono text-[11px] text-white/35">
        {item.rate.table}, {shortDay(item.rate.date)}
      </span>
    </span>
  );
}

function Entries({ entries }) {
  return (
    <Table minWidth="min-w-[880px]" head={["DATE", "DOCUMENT", "APP", "AMOUNT", "NBP RATE", "PLN"]}>
      {entries.map((item) => (
        <tr key={item.id}>
          <td className={`${TD} whitespace-nowrap font-mono text-xs text-white/45`}>{shortDay(item.day)}</td>
          <td className={`${TD} max-w-[320px]`}>
            <span className="flex flex-wrap items-center gap-2">
              <span className="break-all font-mono text-xs text-white">{item.reference}</span>
              <Badge tone={KIND_TONES[item.kind]}>{KIND_LABELS[item.kind].en}</Badge>
            </span>
            {detail(item) ? <span className="mt-0.5 block text-xs text-white/45">{detail(item)}</span> : null}
          </td>
          <td className={`${TD} whitespace-nowrap text-xs text-white/60`}>{APP_LABELS[item.app]}</td>
          <td className={`${TD} whitespace-nowrap tabular-nums text-white/70`}>{formatOriginal(item.minor, item.currency)}</td>
          <td className={`${TD} whitespace-nowrap text-right`}>
            <RateCell item={item} />
          </td>
          <td className={`${TD} whitespace-nowrap text-right font-bold tabular-nums ${item.grosze == null ? "text-white/30" : amountTone(item.grosze)}`}>
            {item.grosze == null ? "Pending" : formatPln(item.grosze)}
          </td>
        </tr>
      ))}
    </Table>
  );
}

export function IncomeError({ period, latest }) {
  return (
    <IncomeShell period={period} latest={latest}>
      <ErrorState
        title="Stripe did not answer"
        action={
          <Link href={pageHref(period.id)} className={buttonClass("secondary")}>
            Try again
          </Link>
        }
      >
        The income could not be read from Stripe. Nothing was changed.
      </ErrorState>
    </IncomeShell>
  );
}

function IncomeShell({ period, latest, generatedAt, children }) {
  return (
    <div className="qp-dash min-h-screen">
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-4 py-8 sm:px-6 sm:py-10">
        <div className="flex flex-col gap-6">
          <PageHeader
            back={{ href: "/admin", label: "ADMIN" }}
            title="Income"
            description={`Platform income in PLN for the uproszczona ewidencja sprzedaży and the quarterly limit.${generatedAt ? ` Generated ${when(generatedAt)}.` : ""}`}
            actions={
              <a href={csvHref(period.id)} className={buttonClass("primary")}>
                Download CSV
              </a>
            }
          />
          <PeriodNav period={period} latest={latest} />
        </div>
        {children}
      </main>
    </div>
  );
}

export default function IncomePanel({ data, period, latest }) {
  const { summary, problems } = data;
  const shown = data.entries.filter((item) => inPeriod(item, period));
  const missing = shown.filter((item) => item.grosze == null).length;
  const label = period.kind === "quarter" ? quarterLabel(period.quarter) : monthName(period.id);

  return (
    <IncomeShell period={period} latest={latest} generatedAt={data.generatedAt}>
      {missing || summary.level !== "ok" ? (
        <div className="qp-dash-enter flex flex-col gap-3">
          <IncomeWarning summary={summary} />
          {missing ? (
            <Notice tone="warning" title={`${missing} ${missing === 1 ? "entry has" : "entries have"} no PLN amount yet`}>
              NBP did not give a rate{problems[0] ? ` (${problems[0]})` : ""}. Totals leave them out and the CSV waits until NBP answers. Reload in a
              minute.
            </Notice>
          ) : null}
        </div>
      ) : null}

      <Section id="limit" title="Quarterly limit" description="Net income of the quarter against 225% of the minimum wage">
        <LimitPanel summary={summary} year={period.year} />
      </Section>

      <Section id="totals" title="Totals" description="In PLN. Refunds and credit notes count on the day they were issued">
        <Totals summary={summary} period={period} />
      </Section>

      <Section id="entries" title={`Entries, ${label}`} description="Oldest first, dated in Warsaw time">
        {shown.length ? (
          <Entries entries={shown} />
        ) : (
          <p className="text-sm font-medium text-white/45">No income in this period</p>
        )}
      </Section>

      <div className="flex flex-col gap-2 text-xs font-medium text-white/40">
        <p className={labelClass}>HOW THIS IS COUNTED</p>
        <p>
          Plan invoices count on the day they were issued or paid, whichever came first. Platform fees count on the day of the sale, fee refunds and
          credit notes on the day they were issued. Other currencies use the NBP table A average rate from the last business day before that day.
        </p>
        <p>
          The monthly platform fee documents sum up the same fees, so they are left out and nothing counts twice. Read only: nothing here writes to
          Stripe.
        </p>
      </div>
    </IncomeShell>
  );
}
