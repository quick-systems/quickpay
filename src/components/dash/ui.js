import Link from "next/link";

import CountUp from "@/components/CountUp";
import { barHeights, trendLabel } from "@/lib/dash-stats";
import { englishT } from "@/lib/i18n";
import { buttonClass, labelClass, panelClass, surfaceClass, textLinkClass } from "@/components/ui/styles";

export { buttonClass, labelClass, panelClass, surfaceClass, textLinkClass };

export const linkButtonClass = buttonClass("secondary");

export const primaryLinkClass = buttonClass("primary");

const BACK_ARROW = (
  <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M10 3 5 8l5 5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export function BackLink({ href, label }) {
  return (
    <Link
      href={href}
      className="inline-flex max-w-full items-center gap-1.5 rounded font-mono text-xs tracking-[0.2em] text-[#b66dff] outline-none transition-colors duration-200 hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/50"
    >
      {BACK_ARROW}
      <span className="truncate">{label}</span>
    </Link>
  );
}

export function PageHeader({ eyebrow, title, description, actions, back }) {
  return (
    <header className="qp-dash-enter flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {back ? (
          <BackLink href={back.href} label={back.label} />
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
    <section aria-labelledby={headingId} className={`qp-dash-enter flex min-w-0 flex-col gap-4 ${className}`}>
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

export function TrendPill({ trend, invert = false, period, t = englishT }) {
  if (!trend) return null;
  const label = trend.direction === "flat" ? t("No change") : trend.direction === "new" ? t("New") : trendLabel(trend);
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
      <span>{period ?? t("vs previous 30 days")}</span>
    </span>
  );
}

export function StatCard({ label, children, hint, trend, invertTrend = false, tone = "default", footer, t = englishT }) {
  const valueTone = { warning: "text-amber-300", muted: "text-white/60", accent: "text-[#c99bff]" }[tone] ?? "text-white";
  return (
    <div className={`flex min-w-0 flex-col gap-2 ${surfaceClass} px-5 py-5 sm:px-6`}>
      <p className={labelClass}>{label}</p>
      <div className={`break-words text-2xl font-black leading-tight tabular-nums ${valueTone}`}>{children}</div>
      {trend && <TrendPill trend={trend} invert={invertTrend} t={t} />}
      {hint && <p className="text-xs font-medium text-white/40">{hint}</p>}
      {footer}
    </div>
  );
}

export function StatGrid({ children, columns = 4, label }) {
  const cols =
    {
      2: "grid-cols-1 sm:grid-cols-2",
      3: "grid-cols-1 sm:grid-cols-3",
      4: "grid-cols-2 lg:grid-cols-4",
      5: "grid-cols-2 max-lg:[&>*:last-child:nth-child(odd)]:col-span-2 lg:grid-cols-5",
      6: "grid-cols-2 sm:grid-cols-3 lg:grid-cols-6",
    }[columns] ?? "grid-cols-1 sm:grid-cols-2";
  return (
    <section
      aria-label={label}
      className={`qp-dash-enter grid gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 ${cols}`}
    >
      {children}
    </section>
  );
}

export function MoneyLines({ lines, negative = false, animate = false, empty = "PLN", t = englishT }) {
  if (!lines || lines.length === 0) return <span className="block">{t.money(0, empty)}</span>;
  return lines.map((line, index) => (
    <span
      key={line.currency}
      className={`block break-words ${index > 0 ? "mt-0.5 text-base font-bold text-white/60" : ""} ${negative ? "text-white/50" : ""}`}
    >
      {negative ? "-" : ""}
      {animate && index === 0 ? <CountUp value={line.amount} currency={line.currency} /> : t.money(line.amount, line.currency)}
    </span>
  ));
}

export function DailyBars({ days, currency, label, t = englishT }) {
  const heights = barHeights(days.map((day) => day.amount));
  if (heights.length === 0) return null;
  const dateLabel = (date) => t.date(`${date}T00:00:00Z`, { day: "numeric", month: "short", timeZone: "UTC" });
  return (
    <figure className="m-0">
      <div className="flex h-28 items-end gap-[3px] lg:h-44" aria-hidden="true">
        {days.map((day, index) => (
          <div key={day.date} className="group relative flex h-full flex-1 items-end">
            <div
              title={`${dateLabel(day.date)}: ${t.money(day.amount, currency)}, ${t.n(day.count, "{count} sale", "{count} sales")}`}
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
                <td>{t.money(day.amount, currency)}</td>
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

const PANEL_BORDERS = {
  default: "border-white/10",
  accent: "border-[#b66dff]/40",
  warning: "border-amber-300/25",
  danger: "border-red-500/25",
};

export function Panel({ id, label, title, description, actions, tone = "default", className = "", children, as: Tag = "section" }) {
  const headingId = id && title ? `${id}-title` : undefined;
  return (
    <Tag
      id={id}
      aria-labelledby={Tag === "section" ? headingId : undefined}
      className={`min-w-0 rounded-2xl border ${PANEL_BORDERS[tone] ?? PANEL_BORDERS.default} ${surfaceClass} p-5 sm:p-8 ${className}`}
    >
      {(label || title || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            {label && <p className={tone === "danger" ? "font-mono text-[10px] tracking-[0.25em] text-red-300/75" : labelClass}>{label}</p>}
            {title && (
              <h2 id={headingId} className={`${label ? "mt-3" : ""} break-words text-lg font-bold text-white`}>
                {title}
              </h2>
            )}
            {description && <div className="mt-1.5 max-w-2xl break-words text-sm font-medium text-white/50">{description}</div>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </Tag>
  );
}

export function ErrorState({ title, children, action, t = englishT }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-2xl border border-red-500/20 bg-red-500/[0.04] px-6 py-10 text-center">
      <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-red-500/25 bg-red-500/10 text-red-300" aria-hidden="true">
        <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M10 6v5m0 3h.01M8.3 3.3 2.2 14a2 2 0 0 0 1.7 3h12.2a2 2 0 0 0 1.7-3L11.7 3.3a2 2 0 0 0-3.4 0Z" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <p className="text-sm font-bold text-white">{title ?? t("Something went wrong")}</p>
      {children && <div className="max-w-sm text-sm font-medium text-white/55">{children}</div>}
      {action && <div className="mt-2 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

export function CheckIcon({ className = "h-3 w-3" }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
      <path d="m4 8.5 2.5 2.5L12 5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function StepProgress({ steps, current, label, t = englishT }) {
  const active = steps[current];
  return (
    <div className="flex flex-col gap-2">
      <ol className="flex items-center gap-1.5" aria-label={label ?? t("Setup steps")}>
        {steps.map((step, index) => {
          const done = index < current;
          const here = index === current;
          return (
            <li key={step.id} className="flex min-w-0 flex-1 flex-col gap-2" aria-current={here ? "step" : undefined}>
              <span className="relative h-1 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                <span
                  className="qp-step-fill absolute inset-0 origin-left rounded-full bg-[#b66dff]"
                  style={{ transform: `scaleX(${done || here ? 1 : 0})`, transitionDelay: here ? "120ms" : "0ms" }}
                />
              </span>
              <span
                className={`hidden min-w-0 items-center gap-1.5 font-mono text-[10px] tracking-[0.2em] transition-colors duration-300 sm:flex ${
                  here ? "text-white" : done ? "text-white/50" : "text-white/25"
                }`}
              >
                {done && <CheckIcon className="h-2.5 w-2.5 shrink-0 text-[#b66dff]" />}
                <span className="truncate">{step.label.toUpperCase()}</span>
                <span className="sr-only">{done ? ` ${t("(done)")}` : here ? ` ${t("(current)")}` : ""}</span>
              </span>
            </li>
          );
        })}
      </ol>
      <p className="font-mono text-[10px] tracking-[0.2em] text-white/45 sm:hidden" aria-hidden="true">
        {t("STEP {step} OF {total}", { step: current + 1, total: steps.length })}
        {active ? ` · ${active.label.toUpperCase()}` : ""}
      </p>
      <p className="sr-only" aria-live="polite">
        {active ? t("Step {step} of {total}: {label}", { step: current + 1, total: steps.length, label: active.label }) : ""}
      </p>
    </div>
  );
}

export function SuccessMark({ className = "h-14 w-14" }) {
  return (
    <span className={`qp-pop relative flex shrink-0 items-center justify-center rounded-full border border-emerald-400/30 bg-emerald-400/10 text-emerald-300 ${className}`} aria-hidden="true">
      <svg viewBox="0 0 24 24" className="h-1/2 w-1/2" fill="none" stroke="currentColor" strokeWidth="2.4">
        <path className="qp-check-draw" d="m5 12.5 4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" pathLength="1" />
      </svg>
    </span>
  );
}
