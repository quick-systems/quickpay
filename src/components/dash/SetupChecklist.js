import Link from "next/link";

import { CheckIcon } from "@/components/dash/ui";
import { buttonClass, labelClass, panelClass } from "@/components/ui/styles";
import { englishT } from "@/lib/i18n";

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
      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-mono text-[11px] font-bold ${
        next ? "border-[#b66dff]/70 bg-[#611aa8]/25 text-white" : "border-white/15 text-white/45"
      }`}
    >
      {index + 1}
    </span>
  );
}

export default function SetupChecklist({ checklist, items, t = englishT }) {
  const left = checklist.total - checklist.done;
  return (
    <section aria-labelledby="setup-title" className={`qp-dash-enter ${panelClass} overflow-hidden`}>
      <div className="flex flex-wrap items-end justify-between gap-4 px-5 pb-5 pt-5 sm:px-6 sm:pt-6">
        <div className="min-w-0">
          <p className={labelClass}>{t("GET READY TO SELL")}</p>
          <h2 id="setup-title" className="mt-2 text-lg font-bold text-white">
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
            className="h-1.5 w-28 overflow-hidden rounded-full bg-white/10"
            role="progressbar"
            aria-label={t("Setup progress")}
            aria-valuemin={0}
            aria-valuemax={checklist.total}
            aria-valuenow={checklist.done}
          >
            <div className="qp-grow h-full origin-left rounded-full bg-[#b66dff]" style={{ transform: `scaleX(${checklist.done / checklist.total})` }} />
          </div>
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
              className={`flex flex-col gap-3 px-5 py-4 transition-colors duration-200 sm:flex-row sm:items-center sm:justify-between sm:px-6 ${next ? "bg-[#611aa8]/[0.07]" : ""}`}
            >
              <div className="flex min-w-0 items-start gap-3.5">
                <StepMark index={index} done={step.done} next={next} />
                <div className="min-w-0 pt-0.5">
                  <p className={`text-sm font-bold ${step.done ? "text-white/45" : "text-white"}`}>
                    {item.title}
                    <span className="sr-only">{step.done ? ` ${t("(done)")}` : ` ${t("(to do)")}`}</span>
                  </p>
                  {!step.done && <p className="mt-0.5 text-xs font-medium text-white/45">{item.hint}</p>}
                </div>
              </div>
              {!step.done && item.actions?.length > 0 && (
                <div className="flex shrink-0 flex-wrap gap-2 pl-10 sm:pl-0">
                  {item.actions.map((action, actionIndex) => (
                    <Link
                      key={action.href}
                      href={action.href}
                      className={buttonClass(next && actionIndex === 0 ? "primary" : "secondary", "sm")}
                    >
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
