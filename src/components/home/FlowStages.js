import { applicationFee } from "@/lib/fees";
import { msg } from "@/lib/i18n";
import { ChannelIcon, CheckIcon, LockIcon, MockField, PopupShell, StatusPill } from "@/components/home/ui";

// The four moments of one sale, as the dashboard, Stripe and Discord show them. No hooks and no text of their own,
// so server components render them with their own t(). fees are the plans' platform fees, Free plan first.

const METHODS = ["Card", "Apple Pay", "Google Pay", "BLIK", "Przelewy24"];

const ORIGINS = [
  { kind: "discord", label: "/buy" },
  { kind: "website", label: msg("Website button") },
  { kind: "page", label: msg("Product page") },
];

export function PayStage({ t }) {
  return (
    <div className="flex w-full max-w-sm flex-col items-center">
      {/* Icon over label: three origins share a phone-width row, so a label wraps to a second line instead of being cut. */}
      <div className="grid w-full grid-cols-3 gap-1.5">
        {ORIGINS.map((origin, index) => (
          <span
            key={origin.kind}
            className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl border px-1.5 py-2 text-center text-[11px] font-medium leading-tight ${
              index === 0 ? "border-[#5865f2]/50 bg-[#5865f2]/15 text-[#c9cdfb]" : "border-white/10 bg-white/[0.03] text-white/55"
            }`}
          >
            <ChannelIcon kind={origin.kind} className="h-3.5 w-3.5 shrink-0" />
            <span>{index === 0 ? origin.label : t(origin.label)}</span>
          </span>
        ))}
      </div>
      <span className="my-2 h-5 w-px bg-gradient-to-b from-[#5865f2]/60 to-[#b66dff]/60" aria-hidden="true" />
      <PopupShell shop="Blockhaven" className="w-full text-left">
        <div className="space-y-3 p-4">
          <div className="flex items-baseline justify-between">
            <p className="text-sm font-semibold">{t("VIP rank")}</p>
            <p className="text-lg font-semibold tabular-nums">{t.money(9.99, "USD")}</p>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {METHODS.map((method, index) => (
              <span
                key={method}
                className={`truncate rounded-lg border px-0.5 py-2 text-center text-[11px] font-medium min-[360px]:px-2 ${
                  index === 0 ? "border-[#b66dff]/60 bg-[#b66dff]/10 text-white" : "border-[#2a2233] bg-[#17121f] text-[#a59bb3]"
                }`}
              >
                {method === "Card" ? t("Card") : method}
              </span>
            ))}
            <span className="rounded-lg border border-dashed border-[#2a2233] px-2 py-2 text-center text-[11px] text-[#a59bb3]">{t("and more")}</span>
          </div>
          <MockField>mira@example.com</MockField>
          <MockField>4242 4242 4242 4242</MockField>
          <div className="lp-pulse-ring flex h-10 items-center justify-center gap-2 rounded-lg bg-[#611aa8] text-sm font-semibold">
            <LockIcon /> {t("Pay {amount}", { amount: t.money(9.99, "USD") })}
          </div>
        </div>
      </PopupShell>
    </div>
  );
}

// The sale every stage follows, in minor units as Stripe counts it.
const SALE_CENTS = 999;

export function StripeStage({ t, fees = [] }) {
  // The fee is worked out the way checkout does it, from the Free plan's percentage, so it never drifts from the plans.
  const feePercent = fees[0];
  const fee = feePercent === undefined ? null : `${t.money(applicationFee(SALE_CENTS, feePercent) / 100, "USD")} (${t.percent(feePercent)})`;
  const rows = [
    [t("Account"), t("Blockhaven (your Stripe account)")],
    [t("Charge type"), t("Direct charge")],
    ...(fee ? [[t("quickpay fee"), fee]] : []),
    [t("Event"), "checkout.session.completed"],
  ];
  return (
    <div className="w-full max-w-md rounded-xl border border-white/[0.08] bg-[#0c0c12] p-5 text-left">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-[12px] font-medium text-white/55">
          <ChannelIcon kind="stripe" className="h-4 w-4 text-[#a5a4ff]" /> Stripe
        </span>
        <StatusPill tone="green">
          <CheckIcon className="h-3 w-3" /> {t("Succeeded")}
        </StatusPill>
      </div>
      <p className="mt-4 text-4xl font-semibold tabular-nums tracking-tight text-white">{t.money(SALE_CENTS / 100, "USD")}</p>
      <p className="mt-1 text-[12px] text-white/40">{t("VIP rank")} · mira@example.com</p>
      <dl className="mt-5 divide-y divide-white/[0.06] border-t border-white/[0.06] text-[12px]">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 py-2">
            <dt className="shrink-0 text-white/40">{label}</dt>
            <dd className="min-w-0 text-right font-medium text-white/80 [overflow-wrap:anywhere]">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function RecordStage({ t }) {
  const rows = [
    { name: t("VIP rank"), place: "Discord", amount: t.money(9.99, "USD"), status: <StatusPill tone="violet">{t("Delivering")}</StatusPill>, fresh: true },
    { name: t("Pro license"), place: "pixelforge.dev", amount: t.money(24, "EUR"), status: <StatusPill tone="green">{t("Paid")}</StatusPill> },
    { name: t("Server booster kit"), place: "Discord", amount: t.money(4.99, "USD"), status: <StatusPill tone="green">{t("Delivered")}</StatusPill> },
    { name: t("Sticker pack"), place: "/p/sticker-pack", amount: t.money(49, "PLN"), status: <StatusPill tone="green">{t("Paid")}</StatusPill> },
  ];
  return (
    <div className="qp-dash w-full max-w-md overflow-hidden rounded-xl border border-white/[0.08] text-left">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
        <p className="text-[13px] font-semibold text-white">{t("Sales")}</p>
        <span className="text-[11px] text-white/40">{t("Today")}</span>
      </div>
      <ul>
        {rows.map((row) => (
          <li key={row.name} className={`flex items-center justify-between gap-3 border-b border-white/[0.04] px-4 py-3 last:border-0 ${row.fresh ? "bg-[#8b5cf6]/[0.08]" : ""}`}>
            <span className="min-w-0">
              <span className="block text-[13px] font-medium leading-snug text-white">{row.name}</span>
              <span className="block text-[11px] text-white/40 [overflow-wrap:anywhere]">{row.place}</span>
            </span>
            <span className="flex shrink-0 items-center gap-3">
              <span className="text-[13px] tabular-nums text-white/80">{row.amount}</span>
              {row.status}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Delivery for the same sale, wherever it was made: the role in Discord, the signed webhook to the seller's backend,
// and the alerts. Sale alerts go to the server's own channel, in English, as the Stripe webhook route writes them.
export function DeliveryStage({ t }) {
  const groups = [
    {
      kind: "discord",
      name: "Discord",
      dark: true,
      lines: [t("Role {role} granted", { role: "@VIP" }), t("DM sent with the order")],
    },
    {
      kind: "website",
      name: t("Your website"),
      lines: [
        t("Signed {event} webhook", { event: <code key="e" className="font-mono text-[12px] text-[#e3cfff]">payment.completed</code> }),
        t("Order sent to {site}", { site: "pixelforge.dev" }),
      ],
    },
    {
      kind: "bell",
      name: t("Notifications"),
      lines: [t("Sale alert in {channel}", { channel: "#sales" }), t("Stripe emailed the receipt")],
    },
  ];
  return (
    <div className="grid w-full max-w-md gap-3 text-left">
      {groups.map((group) => (
        <div key={group.kind} className={group.dark ? "lp-discord rounded-xl p-4" : "rounded-xl border border-white/[0.08] bg-[#0c0b10] p-4"}>
          <p className={`mb-2 flex items-center gap-2 text-[12px] font-semibold ${group.dark ? "text-[#b5bac1]" : "text-white/55"}`}>
            <ChannelIcon kind={group.kind} className="h-3.5 w-3.5" /> {group.name}
          </p>
          <ul className={`space-y-1.5 text-[13px] ${group.dark ? "" : "text-white/85"}`}>
            {group.lines.map((line, index) => (
              <li key={index} className="flex items-center gap-2">
                <CheckIcon className={`h-4 w-4 shrink-0 ${group.dark ? "text-[#23a55a]" : "text-emerald-300"}`} /> <span className="min-w-0 [overflow-wrap:anywhere]">{line}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
