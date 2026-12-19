"use client";

import CountUp from "@/components/CountUp";
import { useT } from "@/components/i18n/I18nProvider";
import { msg } from "@/lib/i18n";

const LABELS = {
  servers: msg("Discord servers selling"),
  websites: msg("Websites selling"),
  buyers: msg("Buyers served"),
  salesVolume: msg("Sold through quickpay"),
  currencies: msg("Currencies at checkout"),
  waysToSell: msg("Ways to sell"),
  topPlanFee: msg("Platform fee on Network"),
  heldBalance: msg("Seller money held by quickpay"),
};

const COLUMNS = {
  1: "sm:grid-cols-1",
  2: "sm:grid-cols-2",
  3: "sm:grid-cols-3",
  4: "sm:grid-cols-2 lg:grid-cols-4",
};

function Row({ items, t }) {
  const locale = t.lang === "pl" ? "pl-PL" : "en-US";
  const format = (item) => {
    if (item.thousands) {
      const money = new Intl.NumberFormat("en-US", { style: "currency", currency: item.currency, notation: "compact", maximumFractionDigits: 1, roundingMode: "floor" });
      return (amount) => money.format(Math.floor(amount) * 1000).replace(/K$/, "k");
    }
    const digits = Number.isInteger(item.value) ? 0 : 1;
    const number = new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
    return (amount) => number.format(digits ? amount : Math.floor(amount));
  };

  return (
    <dl className={`grid grid-cols-2 gap-px ${COLUMNS[items.length] ?? COLUMNS[4]}`}>
      {items.map((item, index) => (
        <div
          key={item.key}
          className={`flex flex-col-reverse justify-end gap-2 bg-black px-5 py-7 sm:px-7 sm:py-8 ${items.length % 2 === 1 && index === items.length - 1 ? "col-span-2 sm:col-span-1" : ""}`}
        >
          <dt className="text-sm font-medium text-white/45">{t(LABELS[item.key])}</dt>
          <dd className="whitespace-nowrap text-3xl font-semibold tracking-tight text-white sm:text-4xl lg:text-5xl">
            <CountUp value={item.value} format={format(item)} duration={1200} />
            {item.suffix && <span className="text-[#b66dff]">{item.suffix}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export default function StatsStrip({ facts, usage }) {
  const t = useT();
  const shown = usage.map((item) => ({ ...item, suffix: "+" }));

  return (
    <section aria-labelledby="stats-title" className="py-8">
      <h2 id="stats-title" className="text-center font-mono text-xs tracking-[0.3em] text-[#b66dff]">
        {t("BY THE NUMBERS")}
      </h2>
      <div className="mt-8 overflow-hidden rounded-2xl border border-white/10 bg-white/10">
        <div className="flex flex-col gap-px">
          {shown.length > 0 && <Row items={shown} t={t} />}
          <Row items={facts} t={t} />
        </div>
      </div>
    </section>
  );
}
