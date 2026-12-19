import { facts } from "@/content/stats";
import { getT } from "@/lib/i18n-server";
import { msg } from "@/lib/i18n";

const LABELS = {
  currencies: msg("Currencies at checkout"),
  waysToSell: msg("Ways to sell"),
  topPlanFee: msg("Platform fee on Network"),
  heldBalance: msg("Seller money held by quickpay"),
};

// Product facts read from the code, rendered once on the server: no counters, no starting values, nothing to hydrate.
export default async function StatsStrip() {
  const t = await getT();
  return (
    <section aria-label={t("quickpay in numbers")} className="lp-reveal border-y border-white/[0.07]">
      <dl className="grid grid-cols-2 lg:grid-cols-4">
        {facts.map((item, index) => (
          <div
            key={item.key}
            className={`flex flex-col-reverse justify-end gap-1.5 px-1 py-7 sm:px-6 lg:py-9 ${index % 2 === 1 ? "border-l border-white/[0.07] pl-5" : ""} ${index > 1 ? "border-t border-white/[0.07] lg:border-t-0" : ""} ${index === 2 ? "lg:border-l" : ""}`}
          >
            <dt className="text-[13px] font-medium text-white/45">{t(LABELS[item.key])}</dt>
            <dd className="text-4xl font-semibold tabular-nums tracking-[-0.05em] text-white sm:text-5xl">
              {item.suffix ? t.percent(item.value) : item.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
