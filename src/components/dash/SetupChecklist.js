"use client";

import Link from "next/link";

import { CheckIcon, loneLinkClass } from "@/components/dash/ui";
import { Button, CopyButton } from "@/components/ui/controls";
import { buttonClass, panelClass, textLinkClass } from "@/components/ui/styles";
import { useDismissibleNotice } from "@/lib/browser-state";
import { useT } from "@/components/i18n/I18nProvider";

export const CHECKLIST_NOTICE = "setup";

function ShareLine({ share }) {
  const t = useT();
  if (!share) return null;
  if (share.url) {
    return (
      <div className="mt-2 flex min-w-0 max-w-md items-center gap-1 rounded-qp-small border border-qp-line bg-white/5 py-1 pl-3 pr-1">
        <span className="min-w-0 flex-1 truncate font-mono text-qp-hint text-qp-text" title={share.url}>
          {share.url}
        </span>
        <CopyButton value={share.url} label={t("Copy the page link")} />
      </div>
    );
  }
  return <p className="mt-1 text-qp-hint text-qp-text-2">{share.text}</p>;
}

// First run checklist on the overview. Progress comes from real data; hiding it is remembered in this browser. Done
// steps fold into one line, and only the next one shows what to do.
export default function SetupChecklist({ checklist, items }) {
  const t = useT();
  const [visible, dismiss] = useDismissibleNotice(CHECKLIST_NOTICE, true, true);
  if (!visible || checklist.complete) return null;
  const left = checklist.total - checklist.done;
  const done = checklist.steps.filter((step) => step.done);
  const current = checklist.steps[checklist.next];
  const later = checklist.steps.filter((step) => !step.done && step !== current);
  const item = items[current.id];

  return (
    <section aria-labelledby="setup-title" className={`qp-dash-enter ${panelClass} p-4 sm:p-6`}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 id="setup-title" className="text-base font-semibold text-qp-text">
          {checklist.done === 0
            ? t.n(checklist.total, "{count} step to your first sale", "{count} steps to your first sale")
            : t.n(left, "{count} step left", "{count} steps left")}
        </h2>
        <div className="flex items-center gap-3">
          <div
            className="h-1.5 w-24 overflow-hidden rounded-full bg-white/15"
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

      {done.length > 0 && (
        <p className="mt-1 flex items-start gap-2 text-sm text-qp-text-3">
          <CheckIcon className="mt-[3px] h-3.5 w-3.5 shrink-0 text-emerald-300" />
          <span>{t("Done: {steps}", { steps: done.map((step) => items[step.id].title).join(", ") })}</span>
        </p>
      )}

      <div className="mt-4 rounded-qp-control bg-qp-accent/[0.1] p-4 sm:p-5">
        <h3 className="text-sm font-semibold text-qp-text">{item.title}</h3>
        <p className="mt-0.5 max-w-xl text-sm text-qp-text-2">{item.hint}</p>
        <ShareLine share={item.share} />
        {(item.actions?.length > 0 || item.docs) && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {item.actions?.map((action, index) => (
              <Link key={action.href} href={action.href} className={buttonClass(index === 0 ? "primary" : "secondary")}>
                {action.label}
              </Link>
            ))}
            {item.docs && (
              <a href={item.docs.href} target="_blank" rel="noopener noreferrer" className={`px-1 py-2 text-sm ${textLinkClass}`}>
                {item.docs.label}
              </a>
            )}
          </div>
        )}
      </div>

      {later.length > 0 && (
        <p className="mt-3 text-sm text-qp-text-3">{t("Then: {steps}", { steps: later.map((step) => items[step.id].title).join(", ") })}</p>
      )}
    </section>
  );
}

export function ChecklistRestore({ complete }) {
  const t = useT();
  const [visible, , restore] = useDismissibleNotice(CHECKLIST_NOTICE, true, true);
  if (visible || complete) return null;
  return (
    <button type="button" onClick={restore} className={loneLinkClass}>
      {t("Show the setup checklist")}
    </button>
  );
}
