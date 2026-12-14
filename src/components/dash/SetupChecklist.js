"use client";

import Link from "next/link";

import { CheckIcon } from "@/components/dash/ui";
import { Button, CopyButton } from "@/components/ui/controls";
import { buttonClass, labelClass, panelClass, textLinkClass } from "@/components/ui/styles";
import { useDismissibleNotice } from "@/lib/browser-state";
import { useT } from "@/components/i18n/I18nProvider";

export const CHECKLIST_NOTICE = "setup";

function StepMark({ index, done, next }) {
  if (done) {
    return (
      <span className="qp-pop flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-400/15 text-emerald-300" aria-hidden="true">
        <CheckIcon className="h-3.5 w-3.5" />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-mono text-[11px] font-semibold ${
        next ? "border-qp-accent/70 bg-qp-accent-strong/25 text-white" : "border-white/15 text-white/45"
      }`}
    >
      {index + 1}
    </span>
  );
}

function ShareLine({ share }) {
  const t = useT();
  if (!share) return null;
  if (share.url) {
    return (
      <div className="mt-2 flex min-w-0 max-w-md items-center gap-1 rounded-qp-small border border-qp-line bg-white/5 py-1 pl-3 pr-1">
        <span className="min-w-0 flex-1 truncate font-mono text-xs text-white/75" title={share.url}>
          {share.url}
        </span>
        <CopyButton value={share.url} label={t("Copy the page link")} />
      </div>
    );
  }
  return <p className="mt-1 text-xs font-medium text-white/60">{share.text}</p>;
}

// First run checklist on the overview. Progress comes from real data; hiding it is remembered in this browser.
export default function SetupChecklist({ checklist, items, compact = false }) {
  const t = useT();
  const [visible, dismiss] = useDismissibleNotice(CHECKLIST_NOTICE, true, true);
  if (!visible || checklist.complete) return null;
  const left = checklist.total - checklist.done;

  return (
    <section aria-labelledby="setup-title" className={`qp-dash-enter ${panelClass} overflow-hidden`}>
      <div className={`flex flex-wrap items-start justify-between gap-3 px-4 pb-4 pt-4 ${compact ? "" : "sm:px-6 sm:pt-6"}`}>
        <div className="min-w-0">
          <p className={labelClass}>{t("GET READY TO SELL")}</p>
          <h2 id="setup-title" className="mt-1 text-base font-semibold text-white">
            {checklist.done === 0
              ? t.n(checklist.total, "{count} step to your first sale", "{count} steps to your first sale")
              : t.n(left, "{count} step left", "{count} steps left")}
          </h2>
        </div>
        <div className="flex items-center gap-3">
          <span className="font-mono text-xs tabular-nums text-white/50">
            {checklist.done}/{checklist.total}
          </span>
          <div
            className="h-1.5 w-20 overflow-hidden rounded-full bg-white/10"
            role="progressbar"
            aria-label={t("Setup progress")}
            aria-valuemin={0}
            aria-valuemax={checklist.total}
            aria-valuenow={checklist.done}
          >
            <div className="qp-grow h-full origin-left rounded-full bg-qp-accent" style={{ transform: `scaleX(${checklist.done / checklist.total})` }} />
          </div>
          <Button variant="ghost" size="sm" onClick={dismiss}>
            {t("Hide")}
            <span className="sr-only"> {t("the setup checklist")}</span>
          </Button>
        </div>
      </div>
      <ol className="divide-y divide-white/5 border-t border-white/5">
        {checklist.steps.map((step, index) => {
          const item = items[step.id];
          const next = index === checklist.next;
          return (
            <li
              key={step.id}
              aria-current={next ? "step" : undefined}
              className={`flex flex-col gap-3 px-4 py-4 transition-colors duration-200 ${compact ? "" : "sm:flex-row sm:items-center sm:justify-between sm:px-6"} ${next ? "bg-qp-accent/[0.07]" : ""}`}
            >
              <div className="flex min-w-0 items-start gap-3.5">
                <StepMark index={index} done={step.done} next={next} />
                <div className="min-w-0 pt-0.5">
                  <p className={`text-sm font-semibold ${step.done ? "text-white/45" : "text-white"}`}>
                    {item.title}
                    <span className="sr-only">{step.done ? ` ${t("(done)")}` : ` ${t("(to do)")}`}</span>
                  </p>
                  {!step.done && <p className="mt-0.5 text-xs font-medium text-white/45">{item.hint}</p>}
                  {!step.done && <ShareLine share={item.share} />}
                  {!step.done && item.docs && (
                    <a href={item.docs.href} target="_blank" rel="noopener noreferrer" className={`mt-1 inline-block text-xs ${textLinkClass}`}>
                      {item.docs.label}
                    </a>
                  )}
                </div>
              </div>
              {!step.done && item.actions?.length > 0 && (
                <div className={`flex shrink-0 flex-wrap gap-2 pl-10 ${compact ? "" : "sm:pl-0"}`}>
                  {item.actions.map((action, actionIndex) => (
                    <Link key={action.href} href={action.href} className={buttonClass(next && actionIndex === 0 ? "primary" : "secondary", "sm")}>
                      {action.label}
                    </Link>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function ChecklistRestore({ complete }) {
  const t = useT();
  const [visible, , restore] = useDismissibleNotice(CHECKLIST_NOTICE, true, true);
  if (visible || complete) return null;
  return (
    <button type="button" onClick={restore} className={`text-sm ${textLinkClass}`}>
      {t("Show the setup checklist")}
    </button>
  );
}
