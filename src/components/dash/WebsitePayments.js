import Link from "next/link";

import { Badge } from "@/components/ui/controls";
import { Panel, linkButtonClass, primaryLinkClass } from "@/components/dash/ui";

const STATES = {
  ready: {
    tone: "success",
    badge: "Taking payments",
    text: "Stripe accepts card payments for your account. Every button on this site can sell.",
  },
  incomplete: {
    tone: "warning",
    badge: "Setup unfinished",
    text: "Stripe still needs a few details. Until then the buttons show as unavailable to buyers.",
  },
  disconnected: {
    tone: "warning",
    badge: "Not connected",
    text: "Connect a Stripe account so buyers can pay. The buttons show as unavailable until you do.",
  },
};

export default function WebsitePayments({ state, feePercent, currencies }) {
  const meta = STATES[state] ?? STATES.disconnected;
  return (
    <Panel
      id="website-payments"
      label="PAYMENTS"
      title="Stripe and currencies"
      tone={state === "ready" ? "default" : "warning"}
      actions={
        <Badge tone={meta.tone} dot>
          {meta.badge}
        </Badge>
      }
    >
      <p className="mt-3 max-w-2xl text-sm font-medium text-white/55">{meta.text}</p>

      <dl className="mt-6 grid gap-px overflow-hidden rounded-xl border border-white/10 bg-white/10 sm:grid-cols-2">
        <div className="bg-[#0d0d0f] px-4 py-3.5">
          <dt className="font-mono text-[10px] tracking-[0.25em] text-white/45">FEE PER SALE</dt>
          <dd className="mt-1.5 text-sm font-bold text-white">{feePercent}% plus Stripe&apos;s processing fee</dd>
        </div>
        <div className="bg-[#0d0d0f] px-4 py-3.5">
          <dt className="font-mono text-[10px] tracking-[0.25em] text-white/45">CURRENCIES</dt>
          <dd className="mt-1.5 flex flex-wrap gap-1.5">
            {currencies.length === 0 ? (
              <span className="text-sm font-medium text-white/45">Set per button. None yet.</span>
            ) : (
              currencies.map((line) => (
                <Badge key={line.currency}>
                  <span className="font-mono">{line.currency}</span>
                  <span className="text-white/35">
                    {line.count} button{line.count === 1 ? "" : "s"}
                  </span>
                </Badge>
              ))
            )}
          </dd>
        </div>
      </dl>

      <p className="mt-3 text-xs font-medium text-white/40">
        Each button charges in its own currency. New buttons start in the one you use most.
      </p>

      <div className="mt-6 flex flex-wrap gap-2 border-t border-white/5 pt-5">
        <Link href="/dash/payouts" className={state === "ready" ? linkButtonClass : primaryLinkClass}>
          {state === "ready" ? "Payout settings" : state === "incomplete" ? "Finish Stripe setup" : "Connect Stripe"}
        </Link>
      </div>
    </Panel>
  );
}
