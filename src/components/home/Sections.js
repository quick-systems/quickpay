import Link from "next/link";

import GetStartedButton from "@/components/GetStartedButton";
import { getT } from "@/lib/i18n-server";
import { msg } from "@/lib/i18n";
import { ArrowIcon, BrowserChrome, ChannelIcon, CheckIcon, StatusPill } from "@/components/home/ui";

export function SectionHeading({ eyebrow, title, lead, align = "center", id }) {
  const centered = align === "center";
  return (
    <div className={centered ? "mx-auto max-w-3xl text-center" : "max-w-2xl"}>
      {eyebrow && <p className="lp-eyebrow">{eyebrow}</p>}
      <h2 id={id} className="lp-h2 lp-ink mt-5">
        {title}
      </h2>
      {lead && <p className={`lp-lead mt-5 ${centered ? "mx-auto max-w-2xl" : ""}`}>{lead}</p>}
    </div>
  );
}

const FLOW = [
  { icon: "user", title: msg("Buyer"), text: msg("Pays by card, BLIK, wallet or any method you turn on.") },
  { icon: "bolt", title: msg("quickpay checkout"), text: msg("Runs the checkout and takes only its platform fee.") },
  { icon: "stripe", title: msg("Your Stripe account"), text: msg("A direct charge. You are the seller of record."), own: true },
  { icon: "bank", title: msg("Your bank"), text: msg("Stripe pays out on its normal schedule.") },
];

export async function MoneyFlow() {
  const t = await getT();
  return (
    <div className="mt-16">
      <ol className="relative grid gap-3 md:grid-cols-4 md:gap-0">
        {FLOW.map((node, index) => (
          <li key={node.title} className="relative flex md:flex-col md:items-center md:px-3 md:text-center">
            {index < FLOW.length - 1 && (
              <div className="lp-track absolute left-[calc(50%+2.25rem)] right-[calc(-50%+2.25rem)] top-7 hidden h-px bg-white/10 md:block" aria-hidden="true">
                <span className="lp-traveller absolute -top-[3px] left-0 block h-[7px] w-10 rounded-full bg-gradient-to-r from-transparent to-[#d9c2ff]" style={{ animationDelay: `${index * 0.6}s` }} />
              </div>
            )}
            <div className="flex w-full items-center gap-4 rounded-2xl border border-white/[0.07] bg-white/[0.015] p-4 md:flex-col md:border-0 md:bg-transparent md:p-0">
              <span
                className={`relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border ${
                  node.own ? "lp-pulse-ring border-[#b66dff]/60 bg-[#1a0f2b] text-[#e3cfff]" : "border-white/10 bg-[#0b0b0f] text-white/70"
                }`}
              >
                <ChannelIcon kind={node.icon} className="h-6 w-6" />
              </span>
              <span className="md:mt-5">
                <span className={`block text-[15px] font-semibold ${node.own ? "text-[#e3cfff]" : "text-white"}`}>{t(node.title)}</span>
                <span className="mt-1 block text-[13px] leading-relaxed text-white/50 md:mx-auto md:max-w-[15rem]">{t(node.text)}</span>
              </span>
            </div>
          </li>
        ))}
      </ol>

      <dl className="mt-16 grid gap-px overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.08] sm:grid-cols-3">
        {[
          { value: "0", label: t("Seller money held by quickpay") },
          { value: "1", label: t("Stripe account for Discord, websites and product pages") },
          { value: t("~15 s"), label: t("From payment to the buyer's Discord role") },
        ].map((fact) => (
          <div key={fact.label} className="flex flex-col-reverse gap-2 bg-[#070709] p-7">
            <dt className="text-[13px] leading-relaxed text-white/50">{fact.label}</dt>
            <dd className="text-4xl font-semibold tracking-tight text-white">{fact.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

const STEPS = [
  { title: msg("Connect Stripe"), text: msg("Sign in with Discord and link your Stripe account.") },
  { title: msg("Create a product"), text: msg("A name, a price and what the buyer gets.") },
  { title: msg("Publish it"), text: msg("Run /buy in Discord, embed a button or share a page.") },
  { title: msg("Get paid"), text: msg("The buyer pays and the money lands on your Stripe account.") },
  { title: msg("It delivers itself"), text: msg("Roles, DMs, codes and webhooks go out on their own.") },
];

function StepVisual({ index, t }) {
  if (index === 0) {
    return (
      <div className="space-y-2">
        <span className="block rounded-lg bg-[#635bff] px-3 py-2 text-center text-[12px] font-semibold text-white">{t("Connect Stripe")}</span>
        <StatusPill tone="green">
          <CheckIcon className="h-3 w-3" /> {t("Charges enabled")}
        </StatusPill>
      </div>
    );
  }
  if (index === 1) {
    return (
      <div className="space-y-1.5 text-[12px]">
        <p className="rounded-md border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-white/80">{t("VIP rank")}</p>
        <p className="flex justify-between rounded-md border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-white/80">
          {t.lang === "pl" ? "9,99" : "9.99"} <span className="text-white/40">USD</span>
        </p>
      </div>
    );
  }
  if (index === 2) {
    return (
      <div className="flex flex-wrap gap-1.5 font-mono text-[10.5px]">
        <span className="rounded-md bg-[#5865f2]/20 px-2 py-1 text-[#c9cdfb]">/buy</span>
        <span className="rounded-md bg-[#b66dff]/15 px-2 py-1 text-[#e3cfff]">&lt;quickpay-checkout-button&gt;</span>
        <span className="rounded-md bg-white/[0.06] px-2 py-1 text-white/70">/p/vip-rank</span>
      </div>
    );
  }
  if (index === 3) {
    return <p className="text-2xl font-semibold tabular-nums tracking-tight text-emerald-300">+{t.money(9.99, "USD")}</p>;
  }
  return (
    <ul className="space-y-1 text-[12px] text-white/75">
      <li className="flex items-center gap-1.5">
        <CheckIcon className="h-3.5 w-3.5 text-emerald-300" /> {t("Role granted")}
      </li>
      <li className="flex items-center gap-1.5">
        <CheckIcon className="h-3.5 w-3.5 text-emerald-300" /> {t("Webhook delivered")}
      </li>
    </ul>
  );
}

export async function FirstSale() {
  const t = await getT();
  return (
    <div className="mt-16">
      <div className="relative">
      <div className="pointer-events-none absolute left-0 right-0 top-[19px] hidden h-px bg-white/10 lg:block" aria-hidden="true">
        <div className="lp-scroll-fill h-full w-full bg-gradient-to-r from-[#611aa8] via-[#b66dff] to-[#d9c2ff]" />
      </div>
      <ol className="relative grid gap-4 lg:grid-cols-5">
        {STEPS.map((step, index) => (
          <li key={step.title} className="lp-scroll-in relative flex flex-col">
            <span className="relative z-10 flex h-10 w-10 items-center justify-center rounded-full border border-[#b66dff]/40 bg-[#0d0916] font-mono text-[13px] font-semibold text-[#e3cfff]">
              {index + 1}
            </span>
            <div className="mt-5 flex flex-1 flex-col rounded-2xl border border-white/[0.07] bg-white/[0.015] p-5">
              <div className="flex min-h-[84px] items-center">
                <div className="w-full">
                  <StepVisual index={index} t={t} />
                </div>
              </div>
              <h3 className="mt-5 text-[15px] font-semibold text-white">{t(step.title)}</h3>
              <p className="mt-1 text-[13px] leading-relaxed text-white/50">{t(step.text)}</p>
            </div>
          </li>
        ))}
      </ol>
      </div>
      <div className="mt-12 flex flex-col items-center justify-center gap-3 sm:flex-row">
        <GetStartedButton />
        <Link href="/docs#connect-stripe" className="lp-btn lp-btn-ghost lp-btn-lg">
          {t("Read the setup guide")}
        </Link>
      </div>
    </div>
  );
}

const BUILT_IN = [
  { tag: "HMAC", title: msg("Signed webhooks"), text: msg("Every event is signed, with a test sender built into the dashboard.") },
  { tag: "REFUND", title: msg("Refunds"), text: msg("Refund from the dashboard. The role is taken back once Stripe confirms.") },
  { tag: "ALERTS", title: msg("Sale notifications"), text: msg("Post sales, refunds, disputes and failed payments to a Discord channel.") },
  { tag: "CSV", title: msg("Sales export"), text: msg("Download every sale as CSV, and your whole account as JSON.") },
  { tag: "PDF", title: msg("Invoices for buyers"), text: msg("Turn on Stripe invoices for your sales, with a PDF for every buyer.") },
  { tag: "DISPUTE", title: msg("Dispute holds"), text: msg("When a buyer disputes, anything not yet delivered is held automatically.") },
];

export async function BuiltIn() {
  const t = await getT();
  return (
    <div className="mt-4 grid gap-px overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.08] sm:grid-cols-2 lg:grid-cols-3">
      {BUILT_IN.map((item) => (
        <div key={item.title} className="bg-[#070709] p-6">
          <p className="font-mono text-[10px] tracking-[0.2em] text-[#c99bff]/80">{item.tag}</p>
          <h3 className="mt-3 text-[15px] font-semibold text-white">{t(item.title)}</h3>
          <p className="mt-1 text-[13px] leading-relaxed text-white/50">{t(item.text)}</p>
        </div>
      ))}
    </div>
  );
}

const SHOP_ITEMS = [
  { name: msg("VIP rank"), price: 9.99, hue: "from-amber-300 to-orange-500" },
  { name: msg("Starter kit"), price: 4.99, hue: "from-sky-300 to-indigo-500" },
  { name: msg("Crate key"), price: 2.49, hue: "from-emerald-300 to-teal-600" },
  { name: msg("Pet companion"), price: 6.99, hue: "from-pink-300 to-fuchsia-600" },
];

export async function QuickshopBand() {
  const t = await getT();
  return (
    <div className="lp-panel grid items-center gap-10 overflow-hidden p-8 sm:p-10 lg:grid-cols-2 lg:p-14">
      <div>
        <p className="lp-eyebrow">quickpay + quickshop</p>
        <h2 className="lp-h2 lp-ink mt-5">{t("Running a Minecraft server?")}</h2>
        <p className="lp-lead mt-5">{t("quickshop is a ready-made store built on quickpay. Add items, share the link, and one plan covers both.")}</p>
        <Link href="https://quickshop.kotelek.dev" className="lp-btn lp-btn-ghost lp-btn-lg mt-8">
          {t("Explore quickshop")} <ArrowIcon />
        </Link>
        <p className="mt-6 max-w-md text-xs leading-relaxed text-white/30">
          {t("Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft.")}
        </p>
      </div>
      <div className="relative">
        <div className="pointer-events-none absolute -inset-10 rounded-full bg-[#8b3dff]/15 blur-3xl" aria-hidden="true" />
        <BrowserChrome url="quickshop.kotelek.dev" className="relative">
          <div className="p-5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-white">Blockhaven</p>
              <span className="rounded-full bg-emerald-400/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">{t("Online")}</span>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              {SHOP_ITEMS.map((item) => (
                <div key={item.name} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                  <div className={`aspect-[4/3] rounded-lg bg-gradient-to-br opacity-80 ${item.hue}`} aria-hidden="true" />
                  <p className="mt-2.5 text-[12px] font-semibold text-white">{t(item.name)}</p>
                  <div className="mt-1.5 flex items-center justify-between">
                    <span className="text-[12px] tabular-nums text-white/60">{t.money(item.price, "USD")}</span>
                    <span className="rounded-md bg-[#611aa8] px-2 py-0.5 text-[10px] font-semibold text-white">{t("Buy")}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </BrowserChrome>
      </div>
    </div>
  );
}

export async function FinalCta() {
  const t = await getT();
  return (
    <div className="relative overflow-hidden rounded-[2rem] border border-white/[0.08] px-6 py-24 text-center sm:px-10 sm:py-32">
      <div className="lp-hero-light" aria-hidden="true" />
      <div className="grid-fade" aria-hidden="true" />
      <div className="lp-horizon !top-[62%]" aria-hidden="true" />
      <div className="relative">
        <h2 className="lp-h1 lp-ink mx-auto max-w-5xl !text-[clamp(2.4rem,5.4vw,4.6rem)]">{t("Your next sale starts here.")}</h2>
        <p className="lp-lead mx-auto mt-6 max-w-xl">{t("Sign in with Discord, connect Stripe and go live in minutes. No monthly fee to start.")}</p>
        <div className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <GetStartedButton />
          <Link href="/docs" className="lp-btn lp-btn-ghost lp-btn-lg">
            {t("Read the documentation")}
          </Link>
        </div>
      </div>
    </div>
  );
}
