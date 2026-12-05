import Link from "next/link";

import CountUp from "@/components/CountUp";
import { formatMoney } from "@/lib/currencies";
import { barHeights, trendLabel } from "@/lib/dash-stats";

export const panelClass = "rounded-2xl border border-white/10 bg-[#0d0a12]";

export const linkButtonClass =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-bold text-white/80 outline-none transition-colors duration-200 hover:border-[#b66dff]/40 hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/50";

export const primaryLinkClass =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#611aa8] px-4 py-2.5 text-sm font-bold text-white outline-none transition-colors duration-200 hover:bg-[#7a2bcc] focus-visible:ring-2 focus-visible:ring-[#b66dff]/60";

export const textLinkClass =
  "rounded font-bold text-[#c99bff] underline decoration-[#b66dff]/30 underline-offset-4 outline-none transition-colors duration-200 hover:text-white hover:decoration-white/40 focus-visible:ring-2 focus-visible:ring-[#b66dff]/50";

export function PageHeader({ eyebrow, title, description, actions, back }) {
  return (
    <header className="qp-dash-enter flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {back ? (
          <Link
            href={back.href}
            className="inline-flex items-center gap-1.5 rounded font-mono text-xs tracking-[0.2em] text-[#b66dff] outline-none transition-colors duration-200 hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/50"
          >
            <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M10 3 5 8l5 5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            {back.label}
          </Link>
        ) : (
          eyebrow && <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">{eyebrow}</p>
        )}
        <h1 className="mt-2 break-words text-2xl font-black text-white sm:text-3xl">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-sm font-medium text-white/50">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Section({ id, title, description, action, children, className = "" }) {
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section aria-labelledby={headingId} className={`qp-dash-enter flex flex-col gap-4 ${className}`}>
      {(title || action) && (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            {title && (
              <h2 id={headingId} className="text-lg font-bold text-white">
                {title}
              </h2>
            )}
            {description && <p className="mt-1 text-sm font-medium text-white/45">{description}</p>}
          </div>
          {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

const TREND_TONES = {
  good: "border-emerald-400/25 bg-emerald-400/[0.08] text-emerald-300",
  bad: "border-red-400/25 bg-red-400/[0.08] text-red-300",
  flat: "border-white/10 bg-white/5 text-white/50",
};

function trendTone(value, invert) {
  if (!value || value.direction === "flat") return "flat";
  const rising = value.direction === "up" || value.direction === "new";
  return rising !== invert ? "good" : "bad";
}

export function TrendPill({ trend, invert = false, period = "vs previous 30 days" }) {
  if (!trend) return null;
  const label = trendLabel(trend);
  const tone = trendTone(trend, invert);
  const arrow = trend.direction === "down" ? "M8 3v10m0 0 4-4m-4 4-4-4" : trend.direction === "flat" ? "M3 8h10" : "M8 13V3m0 0 4 4M8 3 4 7";
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-white/35">
      <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-bold tabular-nums ${TREND_TONES[tone]}`}>
        <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d={arrow} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {label}
      </span>
      <span>{period}</span>
    </span>
  );
}

export function StatCard({ label, children, hint, trend, invertTrend = false, tone = "default", footer }) {
  const valueTone = tone === "warning" ? "text-amber-300" : tone === "muted" ? "text-white/60" : "text-white";
  return (
    <div className="flex min-w-0 flex-col gap-2 bg-[#0d0a12] px-5 py-5 sm:px-6">
      <p className="font-mono text-[10px] tracking-[0.25em] text-white/45">{label}</p>
      <div className={`break-words text-2xl font-black leading-tight tabular-nums ${valueTone}`}>{children}</div>
      {trend && <TrendPill trend={trend} invert={invertTrend} />}
      {hint && <p className="text-xs font-medium text-white/40">{hint}</p>}
      {footer}
    </div>
  );
}

export function StatGrid({ children, columns = 4, label }) {
  const cols = { 2: "grid-cols-1 sm:grid-cols-2", 3: "grid-cols-1 sm:grid-cols-3", 4: "grid-cols-2 lg:grid-cols-4" }[columns] ?? "grid-cols-1 sm:grid-cols-2";
  return (
    <section
      aria-label={label}
      className={`qp-dash-enter grid gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 ${cols}`}
    >
      {children}
    </section>
  );
}

export function MoneyLines({ lines, negative = false, animate = false, empty = "PLN" }) {
  if (!lines || lines.length === 0) return <span className="block">{formatMoney(0, empty)}</span>;
  return lines.map((line, index) => (
    <span
      key={line.currency}
      className={`block break-words ${index > 0 ? "mt-0.5 text-base font-bold text-white/60" : ""} ${negative ? "text-white/50" : ""}`}
    >
      {negative ? "-" : ""}
      {animate && index === 0 ? <CountUp value={line.amount} currency={line.currency} /> : formatMoney(line.amount, line.currency)}
    </span>
  ));
}

export function DailyBars({ days, currency, label }) {
  const heights = barHeights(days.map((day) => day.amount));
  if (heights.length === 0) return null;
  const dateLabel = (date) =>
    new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return (
    <figure className="m-0">
      <div className="flex h-28 items-end gap-[3px] lg:h-44" aria-hidden="true">
        {days.map((day, index) => (
          <div key={day.date} className="group relative flex h-full flex-1 items-end">
            <div
              title={`${dateLabel(day.date)}: ${formatMoney(day.amount, currency)}, ${day.count} sale${day.count === 1 ? "" : "s"}`}
              style={{ height: heights[index] > 0 ? `${heights[index]}%` : "2px", animationDelay: `${index * 12}ms` }}
              className={`qp-bar w-full rounded-t-[3px] transition-colors duration-150 ${
                heights[index] > 0 ? "bg-[#b66dff]/70 group-hover:bg-[#d9bbff]" : "bg-white/10"
              }`}
            />
          </div>
        ))}
      </div>
      <figcaption className="sr-only">{label}</figcaption>
      <table className="sr-only">
        <caption>{label}</caption>
        <tbody>
          {days
            .filter((day) => day.count > 0)
            .map((day) => (
              <tr key={day.date}>
                <th scope="row">{dateLabel(day.date)}</th>
                <td>{formatMoney(day.amount, currency)}</td>
              </tr>
            ))}
        </tbody>
      </table>
    </figure>
  );
}

export function Empty({ title, children, action, icon }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-white/10 px-6 py-12 text-center">
      {icon && (
        <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-[#b66dff]" aria-hidden="true">
          {icon}
        </span>
      )}
      <p className="text-sm font-bold text-white/80">{title}</p>
      {children && <p className="max-w-sm text-sm font-medium text-white/45">{children}</p>}
      {action && <div className="mt-1 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}
