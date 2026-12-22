"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";

import PlanCurrencySwitch, { usePlanCurrency } from "@/components/PlanCurrencySwitch";
import { AnimatedDetails } from "@/components/home/FaqList";
import { ArrowIcon, CheckIcon } from "@/components/home/ui";
import { formatPlanAmount } from "@/lib/plans";
import { useT } from "@/components/i18n/I18nProvider";
import { msg } from "@/lib/i18n";

// Sale amounts for the fee example, per plan currency.
const AMOUNTS = { PLN: [20, 50, 100, 250], EUR: [10, 25, 50, 100], USD: [10, 25, 50, 100] };

// The same rounding as applicationFee() in src/lib/fees.js, in whole minor units, rounded half up. Plan currencies all
// have two decimals, so the minor unit is always a hundredth.
function splitSale(amount, percent) {
  const minor = Math.round(amount * 100);
  const fee = Math.round((minor * percent) / 100);
  return { fee: fee / 100, kept: (minor - fee) / 100 };
}

/**
 * A pill group with a sliding thumb that behaves as radio buttons: one choice is checked, Tab reaches only that one and
 * the arrow keys, Home and End move the choice. Items: { id, label }. With `stretch`, phones get a full-width group of
 * equal buttons instead of one that runs off the screen.
 */
function Choice({ items, value, onChange, label, stretch = false }) {
  const ref = useRef(null);
  const [box, setBox] = useState(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () => {
      const button = node.querySelector('[aria-checked="true"]');
      if (button) setBox({ x: button.offsetLeft, w: button.offsetWidth });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [value]);

  const onKeyDown = (event) => {
    const steps = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    const current = Math.max(0, items.findIndex((item) => item.id === value));
    let next;
    if (event.key in steps) next = (current + steps[event.key] + items.length) % items.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = items.length - 1;
    else return;
    event.preventDefault();
    onChange(items[next].id);
    ref.current?.querySelectorAll('[role="radio"]')[next]?.focus();
  };

  return (
    <div ref={ref} role="radiogroup" aria-label={label} onKeyDown={onKeyDown} className={`lp-seg ${stretch ? "max-sm:flex max-sm:w-full" : ""}`}>
      {box && <span className="lp-seg-thumb" style={{ width: box.w, transform: `translateX(${box.x}px)` }} aria-hidden="true" />}
      {items.map((item) => {
        const checked = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onClick={() => onChange(item.id)}
            className={`lp-seg-btn aria-checked:text-white ${stretch ? "max-sm:flex-1 max-sm:justify-center max-sm:px-2" : ""} ${!box && checked ? "bg-white/10" : ""}`}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

// The calculator is optional, so it starts closed. Links to #fees elsewhere on the page ("Work out one sale") open
// it, on arrival and on a click while already here, since a click on the current hash fires no hashchange.
function useOpenOnHash(hash) {
  useEffect(() => {
    const open = () => {
      const details = document.getElementById(hash.slice(1));
      if (details instanceof HTMLDetailsElement) details.open = true;
    };
    if (window.location.hash === hash) open();
    const onClick = (event) => {
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (link && link.getAttribute("href") === hash) open();
    };
    const onHash = () => {
      if (window.location.hash === hash) open();
    };
    document.addEventListener("click", onClick);
    window.addEventListener("hashchange", onHash);
    return () => {
      document.removeEventListener("click", onClick);
      window.removeEventListener("hashchange", onHash);
    };
  }, [hash]);
}

// The plan is shared with the plan switch above on phones, so the example always matches the card on screen. It sits
// in a native <details>, so without scripts it still opens and shows the default example.
function FeeExample({ cards, currency, planId, setPlanId, t }) {
  useOpenOnHash("#fees");
  const amounts = AMOUNTS[currency] ?? AMOUNTS.USD;
  const [pick, setPick] = useState(1);
  const card = cards.find((item) => item.id === planId) ?? cards[0];
  const amount = amounts[pick];
  const { fee, kept } = splitSale(amount, card.feePercent);
  const feeShare = amount > 0 ? (fee / amount) * 100 : 0;

  return (
    <AnimatedDetails
      id="fees"
      className="lp-reveal mx-auto mt-6 max-w-3xl scroll-mt-24 overflow-hidden rounded-[1.5rem] border border-white/[0.08] bg-[#08070b]"
      summaryClassName="px-5 py-4 transition-colors duration-200 hover:bg-white/[0.02] sm:px-6"
      bodyClassName="border-t border-white/[0.06] p-5 sm:p-6"
      summary={<span className="text-[14.5px] font-semibold text-white">{t("Work out one sale")}</span>}
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <Choice stretch label={t("Plan")} value={planId} onChange={setPlanId} items={cards.map((item) => ({ id: item.id, label: item.name }))} />
        <div className="flex items-center gap-2">
          <Choice
            stretch
            label={t("Sale amount")}
            value={String(pick)}
            onChange={(value) => setPick(Number(value))}
            items={amounts.map((value, index) => ({
              id: String(index),
              // Phones show the bare numbers with the currency once beside them, so all four fit.
              label: (
                <>
                  <span className="sm:hidden">{value}</span>
                  <span className="max-sm:hidden">{formatPlanAmount(value, currency)}</span>
                </>
              ),
            }))}
          />
          <span className="shrink-0 font-mono text-[11px] text-white/40 sm:hidden">{currency}</span>
        </div>
      </div>

      <div className="mt-5 flex h-3 overflow-hidden rounded-full bg-white/[0.04]" aria-hidden="true">
        <div className="rounded-l-full bg-gradient-to-r from-[#2dd4a7]/40 to-[#2dd4a7]/70 transition-[width] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none" style={{ width: `${100 - feeShare}%` }} />
        <div className="bg-[#b66dff] transition-[width] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none" style={{ width: `${feeShare}%`, minWidth: fee > 0 ? 4 : 0 }} />
      </div>

      {/* Phones read the three figures as rows, label beside value, so long labels and amounts never squeeze into a
          third of the screen; wider screens put them side by side. */}
      <dl className="mt-4 grid grid-cols-1 gap-2.5 text-[13px] sm:grid-cols-3 sm:gap-4" aria-live="polite">
        <div className="flex items-baseline justify-between gap-3 sm:block">
          <dt className="text-white/45">{t("Sale")}</dt>
          <dd className="font-semibold tabular-nums text-white sm:mt-1 sm:text-lg">{t.money(amount, currency)}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 sm:block">
          <dt className="flex items-start gap-1.5 text-white/45">
            <span className="mt-[0.45em] h-1.5 w-1.5 shrink-0 rounded-full bg-[#b66dff]" aria-hidden="true" />
            <span className="[overflow-wrap:anywhere]">
              {t("Platform fee")} ({t.percent(card.feePercent)})
            </span>
          </dt>
          <dd className="whitespace-nowrap font-semibold tabular-nums text-white sm:mt-1 sm:text-lg">{fee > 0 ? `-${t.money(fee, currency)}` : t.money(0, currency)}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 sm:block">
          <dt className="flex items-start gap-1.5 text-white/45">
            <span className="mt-[0.45em] h-1.5 w-1.5 shrink-0 rounded-full bg-[#2dd4a7]" aria-hidden="true" />
            <span className="[overflow-wrap:anywhere]">
              {t("You receive")} <span className="text-[12px] text-white/35">({t("minus Stripe's fee")})</span>
            </span>
          </dt>
          <dd className="whitespace-nowrap font-semibold tabular-nums text-[#5ef0c6] sm:mt-1 sm:text-lg">{t.money(kept, currency)}</dd>
        </div>
      </dl>
    </AnimatedDetails>
  );
}

// The few things that set the plans apart, from the shared plan catalog through planCards, so they match what the
// apps enforce. Every card lists the same rows in the same order, so the plans compare line by line; the full list
// of limits is in the docs. Nothing here is listed unless the server enforces it.
function planRows(card, t) {
  const { historyDays, teamMembers, checkoutIdentity, proThemes, customDomain, discordServers, websites, activeProducts, features, webhookEndpoints } = card.limits;
  return [
    {
      id: "servers",
      on: true,
      text: discordServers == null ? t("Unlimited Discord servers") : t.n(discordServers, "{count} Discord server", "{count} Discord servers"),
    },
    { id: "websites", on: true, text: websites == null ? t("Unlimited websites") : t.n(websites, "{count} website", "{count} websites") },
    {
      id: "products",
      on: true,
      text: activeProducts == null ? t("Unlimited active products") : t.n(activeProducts, "{count} active product", "{count} active products"),
    },
    { id: "charts", on: true, text: t.n(historyDays, "{count} days of sales charts", "{count} days of sales charts") },
    {
      id: "team",
      on: teamMembers > 0,
      text: teamMembers > 0 ? t.n(teamMembers, "Team access for {count} person", "Team access for {count} people") : t("Team access"),
    },
    { id: "identity", on: checkoutIdentity, text: t("Checkout name and logo per website") },
    { id: "growth", on: features.affiliates, text: t("Affiliates, scheduled promotions and automations") },
    {
      id: "developers",
      on: features.apiAccess,
      text: features.webhookEndpoints ? t.n(webhookEndpoints, "API keys and {count} webhook endpoint per site", "API keys and {count} webhook endpoints per site") : t("API keys and more webhook endpoints"),
    },
    { id: "shop", on: proThemes && customDomain, text: t("Pro themes and a custom domain"), app: "quickshop" },
    { id: "support", on: card.prioritySupport, text: t("Priority support") },
  ];
}

const TAGLINES = {
  BASIC: msg("For one server or website getting started"),
  PRO: msg("For growing sellers with a small team"),
  NETWORK: msg("For many servers and sites, developers and no fee"),
};

function PlanRows({ card, t }) {
  return (
    <ul className="relative mt-6 space-y-2.5">
      {planRows(card, t).map((row) => (
        <li key={row.id} className={`flex gap-2.5 text-[13.5px] leading-snug ${row.on ? "text-white/80" : "text-white/30"}`}>
          {row.on ? (
            <CheckIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#c99bff]" />
          ) : (
            <span className="mt-[0.55em] h-px w-3.5 shrink-0 bg-white/25" aria-hidden="true" />
          )}
          <span>
            {!row.on && <span className="sr-only">{t("Not included")}: </span>}
            {row.text}
            {row.app && <span className="ml-1.5 whitespace-nowrap rounded-full border border-white/10 px-1.5 py-px align-[1px] font-mono text-[10.5px] text-white/45">{row.app}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

// The fee is shown as plain text, not an animated counter, so it reads the same with or without scripts.
export default function PricingPlans({ cards }) {
  const t = useT();
  const [currency, setCurrency] = usePlanCurrency();
  const { data: session, status } = useSession();
  const signedIn = status === "authenticated" && Boolean(session?.user);
  const planHref = signedIn ? "/dash/account" : `/auth?callbackUrl=${encodeURIComponent("/dash/account")}`;
  // Phones and tablets show one plan at a time, picked here, instead of three full cards in a row down the page.
  const [shown, setShown] = useState(cards[0].id);

  return (
    <div className="mt-12">
      <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
        <span className="text-[13px] text-white/45">{t("Show prices in")}</span>
        <PlanCurrencySwitch value={currency} onChange={setCurrency} label={t("Show prices in")} />
      </div>

      <div className="mt-8 flex justify-center lg:hidden">
        <Choice stretch label={t("Plan")} value={shown} onChange={setShown} items={cards.map((item) => ({ id: item.id, label: item.name }))} />
      </div>

      {/* Phones and tablets stack the three cards in one grid cell and show the picked one, so the row is always as
          tall as the longest card: switching plans here or in the calculator below never moves the page. */}
      <div className="mt-5 grid grid-cols-1 gap-4 sm:mx-auto sm:max-w-xl lg:mt-10 lg:max-w-none lg:grid-cols-3">
        {cards.map((card, index) => {
          const free = card.id === "BASIC";

          return (
            <div
              key={card.id}
              data-shown={card.id === shown}
              className={`lp-reveal lp-lift group relative flex flex-col rounded-[1.75rem] p-px max-lg:[grid-area:1/1] ${card.id === shown ? "" : "max-lg:invisible"} ${
                free ? "bg-gradient-to-b from-[#c084fc] via-[#611aa8]/50 to-white/[0.06]" : "bg-white/[0.08] hover:bg-white/[0.14]"
              }`}
              style={{ animationRangeStart: `entry ${index * 8}%` }}
            >
              {/* Picked after a switch, the card's content fades up: the animation is only set on the picked card, so it
                  starts again each time a card becomes the picked one. */}
              <div className={`relative flex h-full flex-col overflow-hidden rounded-[calc(1.75rem-1px)] p-6 max-lg:group-data-[shown=true]:animate-[lpXIn_0.45s_cubic-bezier(0.16,1,0.3,1)_backwards] motion-reduce:animate-none! sm:p-8 ${free ? "bg-[#0e0918]" : "bg-[#09090c]"}`}>
                {free && <div className="pointer-events-none absolute -top-24 left-1/2 h-48 w-72 -translate-x-1/2 rounded-full bg-[#8b3dff]/30 blur-3xl" aria-hidden="true" />}
                <div className="relative flex items-center justify-between gap-3">
                  <h3 className="text-lg font-semibold text-white">{card.name}</h3>
                  {free && (
                    <span className="rounded-full border border-[#b66dff]/40 bg-[#b66dff]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#e3cfff]">
                      {t("Start here")}
                    </span>
                  )}
                </div>

                <p className="relative mt-1.5 text-[13px] text-white/45">{t(TAGLINES[card.id])}</p>

                <p className="relative mt-6 text-[4rem] font-semibold leading-[0.85] tabular-nums tracking-[-0.06em] text-white sm:text-[4.75rem]">{t.percent(card.feePercent)}</p>
                <p className="relative mt-3 text-sm text-white/50">{card.feePercent === 0 ? t("No platform fee") : t("platform fee per sale")}</p>

                <div className="relative mt-6 flex items-baseline gap-1.5 border-t border-white/[0.07] pt-5">
                  {free ? (
                    <>
                      <span className="text-xl font-semibold text-white">{formatPlanAmount(0, currency)}</span>
                      <span className="text-sm text-white/45">{t("No monthly fee")}</span>
                    </>
                  ) : (
                    <>
                      <span className="text-xl font-semibold tabular-nums text-white">{formatPlanAmount(card.prices[currency], currency)}</span>
                      <span className="text-sm text-white/45">{t("a month")}</span>
                    </>
                  )}
                </div>

                <PlanRows card={card} t={t} />

                <div className="relative mt-auto pt-8">
                  {free ? (
                    <Link href={signedIn ? "/dash" : "/auth"} className="lp-btn lp-btn-primary lp-btn-md w-full">
                      {signedIn ? t("Go to dashboard") : t("Start selling for free")}
                      <ArrowIcon />
                    </Link>
                  ) : (
                    <Link href={planHref} className="lp-btn lp-btn-ghost lp-btn-md w-full">
                      {t("Choose {plan}", { plan: card.name })}
                    </Link>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* What every plan shares, and the two things worth saying once: Stripe's fee is not ours, and the plan is shared
          with quickshop. */}
      <div className="lp-reveal mx-auto mt-6 flex max-w-3xl flex-col items-center gap-2 text-center text-[13px] leading-relaxed text-white/50">
        <p className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
          <span className="text-white/35">{t("Every plan")}:</span>
          <span className="flex items-center gap-1.5">
            <CheckIcon className="h-3.5 w-3.5 text-[#c99bff]" /> {t("Checkout, delivery, refunds and disputes")}
          </span>
          <span className="flex items-center gap-1.5">
            <CheckIcon className="h-3.5 w-3.5 text-[#c99bff]" /> {t("Sales list, exports and webhooks")}
          </span>
        </p>
        <p className="text-white/40">
          {t("Stripe's processing fee is separate, set by Stripe and the same on every plan.")} {t("One plan covers quickpay and quickshop.")}{" "}
          <Link href="/docs#fees" className="lp-link whitespace-nowrap">
            {t("Compare every limit and feature")}
          </Link>
        </p>
      </div>

      <FeeExample cards={cards} currency={currency} planId={shown} setPlanId={setShown} t={t} />
    </div>
  );
}
