"use client";

import { useT } from "@/components/i18n/I18nProvider";

function readAmount(raw) {
  const text = String(raw ?? "").replace(/\s/g, "").replace(",", ".");
  return /^\d+(\.\d{1,2})?$/.test(text) ? Number(text) : NaN;
}

export { readAmount };

const fakeInput = "rounded-qp-small border border-black/10 bg-black/[0.03] px-3 py-2 text-qp-hint text-black/40";

// What a buyer sees in the checkout popup or product page, drawn from the form values.
export function CheckoutPreview({ shop, name, currency, price = null, tip = null, description = null, imageUrl = null }) {
  const t = useT();
  const chips = (tip?.suggested ?? []).map(readAmount).filter((value) => Number.isFinite(value) && value > 0);
  const min = readAmount(tip?.min);
  const max = readAmount(tip?.max);
  const amount = tip ? chips[0] ?? min : readAmount(price);
  return (
    <div aria-hidden="true" className="overflow-hidden rounded-qp-control bg-white text-black shadow-lg">
      {imageUrl && /^https:\/\//.test(imageUrl) && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageUrl} alt="" className="h-28 w-full object-cover" />
      )}
      <div className="flex flex-col gap-3 p-4">
        <div>
          {shop && <p className="text-xs font-semibold uppercase tracking-[0.2em] text-black/40">{shop}</p>}
          <p className="mt-1 break-words text-base font-semibold">{name || t("Your product")}</p>
          {description && <p className="mt-1 line-clamp-3 whitespace-pre-line break-words text-qp-hint text-black/55">{description}</p>}
        </div>
        {tip ? (
          <>
            {chips.length > 0 && (
              <div className="grid grid-cols-4 gap-1.5">
                {chips.slice(0, 4).map((value, index) => (
                  <span
                    key={`${value}-${index}`}
                    className={`truncate rounded-qp-small border px-1 py-1.5 text-center text-qp-hint font-semibold tabular-nums ${index === 0 ? "border-qp-accent-strong bg-qp-accent-strong text-white" : "border-black/10"}`}
                  >
                    {t.money(value, currency)}
                  </span>
                ))}
              </div>
            )}
            <span className={fakeInput}>
              {Number.isFinite(min) && Number.isFinite(max)
                ? t("Any amount from {min} to {max}", { min: t.money(min, currency), max: t.money(max, currency) })
                : t("Any amount")}
            </span>
            <span className={fakeInput}>{t("Your name (shown on stream)")}</span>
            <span className={`${fakeInput} h-12`}>{t("A short message")}</span>
          </>
        ) : (
          <p className="text-2xl font-semibold tabular-nums">{Number.isFinite(amount) ? t.money(amount, currency) : t.money(0, currency)}</p>
        )}
        <span className="rounded-qp-small bg-qp-accent-strong px-3 py-2.5 text-center text-sm font-semibold text-white">
          {Number.isFinite(amount) && amount > 0 ? t("Pay {amount}", { amount: t.money(amount, currency) }) : t("Pay")}
        </span>
      </div>
    </div>
  );
}

export function GoalBarPreview({ title, target, currency }) {
  const t = useT();
  const goal = readAmount(target);
  const raised = Number.isFinite(goal) ? Math.round(goal * 0.35) : 0;
  return (
    <div aria-hidden="true" className="rounded-qp-control border border-qp-line bg-[#141018] p-4">
      <div className="flex items-baseline justify-between gap-3">
        <p className="min-w-0 truncate text-sm font-semibold text-qp-text">{title || t("Your goal")}</p>
        <p className="shrink-0 font-mono text-qp-hint font-semibold tabular-nums text-qp-accent-text">35%</p>
      </div>
      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/10">
        <div className="h-full w-[35%] rounded-full bg-qp-accent" />
      </div>
      <p className="mt-2 text-qp-hint font-medium tabular-nums text-qp-text-2">
        {Number.isFinite(goal) ? t("{raised} of {target}", { raised: t.money(raised, currency), target: t.money(goal, currency) }) : t("Set a target")}
      </p>
    </div>
  );
}

export function DiscordPreview({ server, title, lines, button }) {
  return (
    <div aria-hidden="true" className="rounded-qp-control bg-[#313338] p-4 text-[#dbdee1]">
      <p className="text-xs font-semibold text-[#b5bac1]">{server}</p>
      <div className="mt-2 rounded-md border-l-4 border-qp-accent bg-[#2b2d31] p-3">
        <p className="break-words text-sm font-semibold text-qp-text">{title}</p>
        {lines.map((line, index) => (
          <p key={index} className="mt-1 break-words text-qp-hint">
            {line}
          </p>
        ))}
      </div>
      {button && <span className="mt-3 inline-block rounded bg-[#5865f2] px-3 py-1.5 text-qp-hint font-semibold text-qp-text">{button}</span>}
    </div>
  );
}
