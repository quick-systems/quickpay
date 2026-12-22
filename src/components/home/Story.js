import Image from "next/image";
import Link from "next/link";

import GetStartedButton from "@/components/GetStartedButton";
import { DeliveryStage, PayStage, RecordStage, StripeStage } from "@/components/home/FlowStages";
import { SectionHeading } from "@/components/home/Sections";
import { AppTag, ArrowIcon, BotAvatar, ChannelIcon, CheckIcon, StatusPill } from "@/components/home/ui";
import { getT } from "@/lib/i18n-server";
import { msg } from "@/lib/i18n";

// Two server-rendered stories told by scrolling. Motion (data-steps) lights each step as it passes the reading line
// and draws the line on to the next one; without it, or with reduced motion, every step is shown lit.

/* How it works: two steps everyone does once, then a path per place to sell. ----------------------------------- */

function Chip({ children, className = "" }) {
  return <span className={`inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[12px] font-medium text-white/80 ${className}`}>{children}</span>;
}

const SHARED = [
  {
    title: msg("Sign in with Discord"),
    text: msg("No separate account or password."),
    visual: (t) => (
      <span className="inline-flex items-center gap-2 rounded-lg bg-[#5865f2] px-3.5 py-2 text-[12.5px] font-semibold text-white shadow-[0_12px_28px_-12px_rgba(88,101,242,0.9)]">
        <ChannelIcon kind="discord" className="h-4 w-4" /> {t("Sign in with Discord")}
      </span>
    ),
  },
  {
    title: msg("Connect Stripe"),
    text: msg("Your own Stripe account receives every payment."),
    visual: (t) => (
      <span className="flex flex-wrap items-center justify-center gap-2">
        <span className="rounded-lg bg-[#635bff] px-3.5 py-2 text-[12.5px] font-semibold text-white">{t("Connect Stripe")}</span>
        <StatusPill tone="green">
          <CheckIcon className="h-3 w-3" /> {t("Charges enabled")}
        </StatusPill>
      </span>
    ),
  },
];

const PATHS = [
  {
    kind: "discord",
    label: msg("In Discord"),
    steps: [
      {
        title: msg("Add the bot"),
        text: msg("Invite quickpay to a server you own or manage."),
        visual: () => (
          <span className="flex items-center gap-2 rounded-lg bg-[#2b2d31] px-3 py-2 text-[12.5px] font-semibold text-white">
            <BotAvatar className="h-6 w-6" /> quickpay <AppTag />
          </span>
        ),
      },
      {
        title: msg("Create products"),
        text: msg("Roles, timed roles, subscriptions or unique codes."),
        visual: (t) => (
          <span className="flex flex-wrap items-center justify-center gap-1.5">
            <Chip>{t("VIP rank")}</Chip>
            <Chip className="font-mono text-[#c9cdfb]">@VIP</Chip>
            <Chip className="tabular-nums">{t.money(9.99, "USD")}</Chip>
          </span>
        ),
      },
      {
        title: msg("Members run /buy"),
        text: msg("The bot delivers the role or code once Stripe confirms."),
        visual: (t) => (
          <span className="flex flex-wrap items-center justify-center gap-1.5">
            <Chip className="border-[#5865f2]/40 bg-[#5865f2]/15 font-mono text-[#c9cdfb]">/buy</Chip>
            <ArrowIcon className="text-white/30" />
            <Chip className="border-emerald-400/25 bg-emerald-400/10 text-emerald-200">
              <CheckIcon className="h-3.5 w-3.5" /> {t("Role {role} granted", { role: "@VIP" })}
            </Chip>
          </span>
        ),
      },
    ],
  },
  {
    kind: "website",
    label: msg("On your website"),
    steps: [
      {
        title: msg("Add your website"),
        text: msg("Register the address you sell from. No website? Use a product page."),
        visual: () => <Chip className="font-mono text-white/70">https://pixelforge.dev</Chip>,
      },
      {
        title: msg("Create a checkout button"),
        text: msg("A fixed price, or pay what you want for tips."),
        visual: (t) => (
          <span className="rounded-lg bg-[#611aa8] px-3.5 py-2 text-[12.5px] font-semibold text-white shadow-[0_12px_28px_-14px_rgba(139,61,255,0.9)]">
            {t("Buy {name} - {price}", { name: t("Pro license"), price: t.money(24, "EUR") })}
          </span>
        ),
      },
      {
        title: msg("Paste one snippet"),
        text: msg("Buyers pay in an embedded Stripe checkout on your page."),
        visual: () => <Chip className="font-mono text-[#e3cfff]">&lt;quickpay-checkout-button&gt;</Chip>,
      },
    ],
  },
];

function PathStep({ step, number, t, last = false }) {
  return (
    <li data-step className={`lp-pstep relative flex flex-col items-center text-center ${last ? "flex-1" : ""}`}>
      <span className="lp-pnode relative z-[1] flex h-11 w-11 items-center justify-center rounded-full border font-mono text-[13px] font-semibold tabular-nums">
        {String(number).padStart(2, "0")}
      </span>
      <div className="lp-pcard lp-lift mt-4 w-full rounded-[1.4rem] border border-white/[0.08] bg-gradient-to-b from-white/[0.05] to-white/[0.01] px-5 pb-5 pt-6">
        <div className="flex min-h-[2.75rem] items-center justify-center">{step.visual(t)}</div>
        <h3 className="mt-5 text-[17px] font-semibold tracking-tight text-white">{t(step.title)}</h3>
        <p className="mx-auto mt-1.5 max-w-[19rem] text-[14px] leading-relaxed text-white/55">{t(step.text)}</p>
      </div>
      {/* The line on to the next step draws once this one is reached. */}
      <span className={`lp-plink relative w-px overflow-hidden bg-white/10 ${last ? "flex-1" : "h-10"}`} aria-hidden="true">
        <span className="absolute inset-0 origin-top bg-gradient-to-b from-[#b66dff] to-[#8b3dff]" />
      </span>
    </li>
  );
}

export async function HowItWorks() {
  const t = await getT();
  return (
    <section id="journey" data-band className="lp-section lp-band relative scroll-mt-16 overflow-hidden">
      <div className="lp-glow lp-drift left-[8%] top-[30%] h-80 w-[30rem] bg-[#5865f2]/20" aria-hidden="true" />
      <div className="lp-glow lp-drift-rev right-[6%] top-[55%] h-80 w-[30rem] bg-[#8b3dff]/20" aria-hidden="true" />
      <div className="relative mx-auto max-w-6xl px-5 sm:px-6">
        <SectionHeading eyebrow={t("How it works")} title={t("From zero to your first sale")} lead={t("Two steps you do once, then the path for where you sell.")} />

        <div data-steps="free" className="mt-16 sm:mt-20">
          <ol className="mx-auto max-w-sm">
            {SHARED.map((step, index) => (
              <PathStep key={step.title} step={step} number={index + 1} t={t} />
            ))}
          </ol>

          {/* Wide screens: the path splits in two from the middle, one branch per place to sell. */}
          <div data-step className="lp-fork relative mx-auto hidden h-12 max-w-4xl lg:block" aria-hidden="true">
            <span className="lp-fork-bar origin-right" />
            <span className="lp-fork-bar origin-left" />
            <span className="lp-fork-drop" />
            <span className="lp-fork-drop" />
          </div>

          <div className="mx-auto grid max-w-4xl gap-x-10 lg:grid-cols-2">
            {PATHS.map((path) => (
              <div key={path.kind} className="mx-auto flex w-full max-w-sm flex-col">
                <p className="mb-5 flex items-center justify-center gap-2 text-[14px] font-semibold text-white">
                  <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${path.kind === "discord" ? "bg-[#5865f2]/20 text-[#c9cdfb]" : "bg-[#b66dff]/15 text-[#e3cfff]"}`}>
                    <ChannelIcon kind={path.kind} className="h-4 w-4" />
                  </span>
                  {t(path.label)}
                </p>
                <ol className="flex flex-1 flex-col">
                  {path.steps.map((step, index) => (
                    <PathStep key={step.title} step={step} number={SHARED.length + index + 1} t={t} last={index === path.steps.length - 1} />
                  ))}
                </ol>
              </div>
            ))}
          </div>

          <div data-step className="lp-fork lp-merge relative mx-auto hidden h-10 max-w-4xl lg:block" aria-hidden="true">
            <span className="lp-fork-bar origin-left" />
            <span className="lp-fork-bar origin-right" />
            <span className="lp-fork-drop" />
          </div>

          <div data-step className="lp-pstep lp-pend mx-auto flex w-fit items-center gap-2.5 rounded-full border border-emerald-400/25 bg-emerald-400/[0.07] py-2 pl-2 pr-4 text-[14px] font-semibold text-emerald-100">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-400/15 text-emerald-300">
              <CheckIcon className="h-4 w-4" />
            </span>
            {t("Paid into your Stripe account")}
          </div>
        </div>

        <div className="mt-12 flex flex-col items-center justify-center gap-3 sm:flex-row" data-reveal="up">
          <GetStartedButton className="w-full sm:w-auto" />
          <Link href="/docs#connect-stripe" className="lp-btn lp-btn-ghost lp-btn-lg w-full sm:w-auto">
            {t("Read the setup guide")}
          </Link>
        </div>
      </div>
    </section>
  );
}

/* The payment flow: who does what with one payment, and where the money goes. ------------------------------- */

function Actor({ kind, children }) {
  const tone = {
    buyer: "border-white/15 bg-white/[0.05] text-white/80",
    stripe: "border-[#635bff]/40 bg-[#635bff]/15 text-[#c8c6ff]",
    quickpay: "border-[#b66dff]/40 bg-[#b66dff]/12 text-[#e3cfff]",
    deliver: "border-emerald-400/25 bg-emerald-400/10 text-emerald-200",
  }[kind];
  return <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-semibold ${tone}`}>{children}</span>;
}

// Who does what with one payment, in order: the buyer, Stripe on the seller's own account, quickpay's fee, delivery.
const STAGES = [
  { id: "pay", title: msg("The buyer checks out."), text: msg("From Discord, your website or a product page, into one checkout."), Visual: PayStage },
  { id: "stripe", title: msg("Stripe confirms."), text: msg("A direct charge on your own Stripe account, with you as the merchant of record."), Visual: StripeStage },
  { id: "record", title: msg("quickpay records the sale."), text: msg("Straight from Stripe, never from the browser. Only your plan's platform fee comes off: {fees}."), Visual: RecordStage },
  { id: "deliver", title: msg("Delivery runs itself."), text: msg("A role in Discord, a signed webhook to your website and a sale alert for you."), Visual: DeliveryStage },
];

function actorFor(id, t) {
  if (id === "pay") {
    return (
      <Actor kind="buyer">
        <ChannelIcon kind="user" className="h-3.5 w-3.5" /> {t("Buyer")}
      </Actor>
    );
  }
  if (id === "stripe") {
    return (
      <Actor kind="stripe">
        <ChannelIcon kind="stripe" className="h-3.5 w-3.5" /> Stripe
      </Actor>
    );
  }
  if (id === "record") {
    return (
      <span className="flex flex-wrap items-center gap-1.5">
        <Actor kind="quickpay">
          <Image src="/logo.webp" width={14} height={14} alt="" aria-hidden="true" className="rounded-full bg-black" /> quickpay
        </Actor>
        <span className="rounded-full border border-white/10 px-2.5 py-1 text-[12px] font-medium text-white/60">{t("Platform fee only")}</span>
      </span>
    );
  }
  return (
    <span className="flex flex-wrap gap-1.5">
      <Actor kind="deliver">
        <ChannelIcon kind="discord" className="h-3.5 w-3.5" /> Discord
      </Actor>
      <Actor kind="deliver">
        <ChannelIcon kind="website" className="h-3.5 w-3.5" /> {t("Your website")}
      </Actor>
    </span>
  );
}

export async function PaymentFlow({ fees = [] }) {
  const t = await getT();
  const feeList = fees.map((fee) => t.percent(fee)).join(" · ");
  // What comes off one payment before it is paid out, and who takes it. Amounts are never invented here: Stripe's
  // fee is Stripe's own pricing, quickpay's is the plan's percentage, and the calculator in Pricing works one out.
  const deductions = [
    { label: t("Stripe processing fee"), value: t("Stripe's own pricing, on your account") },
    { label: t("quickpay platform fee"), value: t("{fees} by plan", { fees: feeList }) },
  ];
  return (
    <section id="payouts" className="lp-money relative scroll-mt-16 overflow-hidden">
      <div className="lp-money-sky" aria-hidden="true">
        <span className="lp-money-column" />
        <span className="lp-money-pool" />
        <div className="lp-noise opacity-40" />
      </div>
      <div className="relative z-[2] mx-auto max-w-6xl px-5 py-[clamp(5rem,11vw,9rem)] sm:px-6">
        <div className="lp-reveal text-center">
          <p className="lp-eyebrow justify-center">{t("Your money")}</p>
          <h2 className="lp-display mt-6 !text-[clamp(3.4rem,9.5vw,8rem)]">
            <span className="lp-ink block pb-[0.06em]">{t("Paid to you.")}</span>
            <span className="lp-ink-violet block pb-[0.08em]">{t("Not to us.")}</span>
          </h2>
          <p className="lp-lead mx-auto mt-7 max-w-xl">{t("Every payment is created on your own Stripe account. quickpay never holds your money.")}</p>
        </div>

        <ol data-steps className="lp-flow relative mx-auto mt-16 max-w-5xl sm:mt-24">
          {STAGES.map(({ id, title, text, Visual }, index) => (
            <li key={id} data-step className="lp-flow-row relative grid gap-6 pb-14 pl-12 last:pb-0 sm:pl-16 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:items-start lg:gap-14 lg:pb-16">
              {/* The node, and the line from it to the next one, which fills once the next step is reached. */}
              <span className="lp-flow-dot absolute left-0 top-0 z-[1] flex h-9 w-9 items-center justify-center rounded-full border font-mono text-[12px] font-semibold tabular-nums sm:left-2" aria-hidden="true">
                {index + 1}
              </span>
              {index < STAGES.length - 1 && (
                <span className="lp-flow-wire absolute bottom-0 left-[1.0625rem] top-9 w-px overflow-hidden bg-white/10 sm:left-[1.5625rem]" aria-hidden="true">
                  <span className="absolute inset-0 origin-top bg-gradient-to-b from-[#b66dff] via-[#8b3dff] to-[#635bff]" />
                </span>
              )}
              <div className="lp-flow-text min-w-0 lg:pt-1">
                {actorFor(id, t)}
                <h3 className="lp-h3 mt-4 text-white">{t(title)}</h3>
                <p className="mt-3 max-w-md text-[15px] leading-relaxed text-white/58">{t(text, { fees: feeList })}</p>
              </div>
              <div className="lp-flow-visual flex min-w-0 justify-center lg:justify-end">
                <Visual t={t} fees={fees} />
              </div>
            </li>
          ))}
        </ol>

        {/* Where it ends: the seller's own bank, paid by Stripe. quickpay only ever takes its platform fee. */}
        <div data-reveal="rise" className="relative mx-auto mt-16 max-w-3xl sm:mt-20">
          <div className="pointer-events-none absolute -inset-10 rounded-[3rem] bg-[radial-gradient(closest-side,rgb(139_61_255/0.3),transparent)] blur-2xl" aria-hidden="true" />
          <div className="lp-sheen relative rounded-[1.75rem] p-px">
            <div className="relative grid gap-6 rounded-[calc(1.75rem-1px)] bg-gradient-to-b from-[#1a1029] to-[#0b0813] px-6 py-7 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center sm:gap-8 sm:px-8">
              <div className="flex items-center gap-4">
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#b66dff] to-[#611aa8] text-white shadow-[0_14px_40px_-10px_rgba(182,109,255,0.9)]">
                  <ChannelIcon kind="bank" className="h-6 w-6" />
                </span>
                <span>
                  <span className="block text-xl font-semibold tracking-tight text-white">{t("Your bank")}</span>
                  <span className="mt-1 block text-[13px] leading-relaxed text-white/55">{t("Stripe pays out on its normal schedule.")}</span>
                </span>
              </div>
              <dl className="divide-y divide-white/[0.06] text-[13px] sm:border-l sm:border-white/[0.08] sm:pl-8">
                {deductions.map((row) => (
                  <div key={row.label} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2.5 first:pt-0 last:pb-0">
                    <dt className="text-white/85">{row.label}</dt>
                    <dd className="text-white/50">{row.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </div>

        {/* The one place the page speaks of payment methods: which ones a buyer sees is the seller's own Stripe setting. */}
        <p data-reveal="up" className="mx-auto mt-8 max-w-xl text-center text-[13px] leading-relaxed text-white/45">
          {t("Payments powered by Stripe. Available payment methods depend on your Stripe account and region.")}
        </p>

        <div data-reveal="up" className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link href="#fees" className="lp-btn lp-btn-ghost lp-btn-sm">
            {t("Work out one sale")} <ArrowIcon />
          </Link>
          <Link href="/docs#payouts" className="lp-btn lp-btn-ghost lp-btn-sm">
            {t("How payouts work")} <ArrowIcon />
          </Link>
        </div>
      </div>
    </section>
  );
}
