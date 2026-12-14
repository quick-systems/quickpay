"use client";

import { useState } from "react";

import { Badge, Button, EmptyState } from "@/components/ui/controls";
import { useSetup } from "@/components/dash/setup/useSetup";
import { segmentClass, segmentGroupClass } from "@/components/ui/styles";
import { useToast } from "@/components/ToastContext";
import { useT } from "@/components/i18n/I18nProvider";
import { msg } from "@/lib/i18n";

const FILTERS = [
  ["all", msg("All")],
  ["shown", msg("filter::Shown")],
  ["hidden", msg("filter::Hidden")],
];

function TipRow({ tip, busy, onToggle }) {
  const t = useT();
  const quiet = tip.hidden || tip.refunded;
  return (
    <li className={`min-w-0 rounded-qp-control border bg-white/[0.03] p-4 transition-colors duration-200 ${tip.hidden ? "border-white/5" : "border-qp-line"}`}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-56">
          <p className="flex min-w-0 flex-wrap items-center gap-2">
            <span className={`truncate font-semibold ${tip.name ? "text-white" : "text-white/55"}`} title={tip.name ?? undefined}>
              {tip.name || t("Anonymous")}
            </span>
            <span className={`font-semibold tabular-nums ${tip.refunded ? "text-white/40 line-through" : "text-qp-accent-text"}`}>
              {t.money(tip.amount, tip.currency)}
            </span>
            {tip.hidden && <Badge>{t("tip::Hidden")}</Badge>}
            {tip.refunded && <Badge tone="warning">{t("tip::Refunded")}</Badge>}
            {!tip.refunded && tip.refundedAmount > 0 && <Badge tone="warning">{t("Partly refunded")}</Badge>}
            {tip.flagged && (
              <span title={t("Blocked words are replaced with asterisks on overlays, the goal bar and in Discord.")}>
                <Badge tone="accent">{t("Words masked")}</Badge>
              </span>
            )}
          </p>
          <p className="mt-1 truncate text-xs font-medium text-white/40">
            <time dateTime={tip.at} title={t.date(tip.at, { dateStyle: "short", timeStyle: "medium" })}>
              {tip.when}
            </time>
            <span aria-hidden="true"> · </span>
            {tip.product}
            <span aria-hidden="true"> · </span>
            {tip.place}
          </p>
        </div>
        <Button
          size="sm"
          variant={tip.hidden ? "secondary" : "ghost"}
          busy={busy}
          onClick={() => onToggle(tip)}
          aria-label={tip.hidden ? t("Show the tip from {name}", { name: tip.name || t("Anonymous") }) : t("Hide the tip from {name}", { name: tip.name || t("Anonymous") })}
        >
          {tip.hidden ? t("Show") : t("Hide")}
        </Button>
      </div>
      {tip.message ? (
        <p className={`mt-3 whitespace-pre-wrap break-words rounded-qp-small border border-white/5 bg-black/30 px-3 py-2.5 text-sm font-medium leading-relaxed ${quiet ? "text-white/35" : "text-white/80"}`}>
          {tip.message}
        </p>
      ) : (
        <p className="mt-2 text-xs font-medium text-white/30">{t("No message")}</p>
      )}
    </li>
  );
}

export default function TipMessages({ initialTips, hasProducts }) {
  const t = useT();
  const { toast } = useToast();
  const [tips, setTips] = useState(initialTips);
  const [filter, setFilter] = useState("all");
  const [busy, setBusy] = useState(null);
  const setup = useSetup("tips");

  const toggle = async (tip) => {
    setBusy(tip.id);
    try {
      const response = await fetch(`/api/tips/${encodeURIComponent(tip.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hidden: !tip.hidden }),
      });
      const data = await response.json().catch(() => ({ error: true }));
      if (data.error) throw new Error(t.api(data.message, "Could not update the tip. Try again."));
      setTips((list) => list.map((entry) => (entry.id === tip.id ? { ...entry, hidden: data.tip.hidden } : entry)));
      toast(
        data.tip.hidden ? t("Tip hidden") : t("Tip shown"),
        data.tip.hidden ? t("Its name and message no longer appear on your alert overlay.") : t("It can appear on your overlays again."),
        { type: "success" }
      );
    } catch (error) {
      toast(t("Could not update the tip"), error.message, { type: "error" });
    }
    setBusy(null);
  };

  if (tips.length === 0) {
    return (
      <EmptyState
        title={t("No tips yet")}
        icon={
          <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d="M10 16.5s-6-3.6-6-8.2A3.3 3.3 0 0 1 10 6.4a3.3 3.3 0 0 1 6 1.9c0 4.6-6 8.2-6 8.2Z" strokeLinejoin="round" />
          </svg>
        }
        action={
          !hasProducts && (
            <Button variant="primary" onClick={setup.start}>
              {t("Set up tips")}
            </Button>
          )
        }
      >
        {hasProducts
          ? t("When someone tips, their name, amount and message show up here. You can hide any tip from your overlays.")
          : t("Create a pay what you want product first. Supporters then choose the amount and can leave a short public message.")}
      </EmptyState>
    );
  }

  const shown = tips.filter((tip) => (filter === "hidden" ? tip.hidden : filter === "shown" ? !tip.hidden : true));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="radiogroup" aria-label={t("Show messages")} className={segmentGroupClass}>
          {FILTERS.map(([key, label]) => (
            <button key={key} type="button" role="radio" aria-checked={filter === key} onClick={() => setFilter(key)} className={segmentClass(filter === key)}>
              {t(label)}
            </button>
          ))}
        </div>
        <p className="text-xs font-medium text-white/40">
          {t.n(tips.length, "Latest {count} tips. Hidden tips stay off your alert overlay. The amount still counts towards goals.", "Latest {count} tips. Hidden tips stay off your alert overlay. The amount still counts towards goals.")}
        </p>
      </div>
      {shown.length === 0 ? (
        <p className="rounded-qp-control border border-dashed border-qp-line px-4 py-8 text-center text-sm font-medium text-white/45">{t("Nothing here.")}</p>
      ) : (
        <ul className="grid min-w-0 grid-cols-1 gap-2">
          {shown.map((tip) => (
            <TipRow key={tip.id} tip={tip} busy={busy === tip.id} onToggle={toggle} />
          ))}
        </ul>
      )}
    </div>
  );
}
