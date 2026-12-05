"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { legalFetch } from "@/lib/legal-client";

import Modal from "@/components/ui/Modal";
import { Badge, Button, Field, inputClass } from "@/components/ui/controls";
import { usePopup } from "@/components/PopupContext";
import { useToast } from "@/components/ToastContext";

const STATE_TEXT = {
  ready: { tone: "success", label: "Ready", text: "Card payments land directly in this Stripe account." },
  no_stripe: { tone: "warning", label: "Stripe not connected", text: "This account has not connected Stripe, so /buy is blocked." },
  stripe_incomplete: { tone: "warning", label: "Setup unfinished", text: "Stripe still needs details before it accepts payments." },
  no_owner: { tone: "warning", label: "Not linked", text: "No account receives payments for this server yet." },
};

async function payoutsRequest(guildId, body) {
  const response = await legalFetch(`/api/guilds/${guildId}/payouts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.error) throw new Error(data.message || "Something went wrong. Try again.");
  return data;
}

function Avatar({ person }) {
  return person?.image ? (
    <span
      aria-hidden="true"
      style={{ backgroundImage: `url(${JSON.stringify(person.image)})` }}
      className="h-10 w-10 shrink-0 rounded-full bg-cover bg-center"
    />
  ) : (
    <span className="h-10 w-10 shrink-0 rounded-full border border-white/10 bg-white/5" />
  );
}

function HandoverModal({ open, onClose, guildId, onDone }) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const valid = /^\d{15,25}$/.test(value);

  const submit = async (event) => {
    event?.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      await payoutsRequest(guildId, { action: "offer", discordUserId: value });
      setValue("");
      onDone();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="sm"
      title="Hand over payouts"
      description="They accept from this page, so they need Manage Server in this Discord server and a finished Stripe account. Nothing changes until they accept. Orders already paid stay with you."
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit} busy={busy} disabled={!valid}>
            Send handover
          </Button>
        </>
      }
    >
      <form onSubmit={submit}>
        <Field
          label="Their Discord user ID"
          hint="In Discord turn on Developer Mode, then right click the person and pick Copy User ID."
          error={error}
        >
          {({ id, invalid }) => (
            <input
              id={id}
              aria-invalid={invalid}
              className={inputClass}
              inputMode="numeric"
              autoComplete="off"
              value={value}
              onChange={(event) => setValue(event.target.value.replace(/\D/g, "").slice(0, 25))}
              placeholder="123456789012345678"
              data-autofocus
            />
          )}
        </Field>
      </form>
    </Modal>
  );
}

const eventTime = (iso) =>
  new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) + " UTC";

function who(person, start = false) {
  if (!person) return start ? "Someone" : "someone";
  if (person.you) return start ? "You" : "you";
  return person.name || "Unnamed account";
}

function eventText({ action, actor, from, to }) {
  if (action === "claim") {
    return from
      ? `${who(actor, true)} moved payouts from ${who(from)} to ${who(to)}.`
      : `${who(actor, true)} linked payouts to ${who(to)}.`;
  }
  if (action === "offer") return `${who(actor, true)} offered payouts to ${who(to)}.`;
  if (action === "cancel") return `${who(actor, true)} cancelled the handover to ${who(to)}.`;
  if (action === "accept") return `${who(actor, true)} accepted payouts from ${who(from)}.`;
  if (action === "decline") return `${who(actor, true)} declined the handover from ${who(from)}.`;
  if (action === "expire") return `The handover to ${who(to)} expired.`;
  if (action === "release") return "Payouts were released because the account receiving them was deleted.";
  return "Payouts changed.";
}

function PayoutHistory({ events }) {
  return (
    <div className="mt-6">
      <h3 className="text-sm font-bold text-white">Recent changes</h3>
      <p className="mt-1 text-xs font-medium text-white/40">
        Every claim, handover and response for this server&apos;s payouts. Only you and the Discord server owner can see this.
      </p>
      {events.length ? (
        <ul className="mt-3 divide-y divide-white/5 rounded-xl border border-white/10 bg-white/5">
          {events.map((event) => (
            <li key={event.id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-sm font-medium text-white/70">{eventText(event)}</span>
              <time dateTime={event.createdAt} className="shrink-0 text-xs font-medium text-white/40">
                {eventTime(event.createdAt)}
              </time>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm font-medium text-white/40">
          No payout changes yet.
        </p>
      )}
    </div>
  );
}

export default function PaymentsCard({ guildId, payments }) {
  const router = useRouter();
  const { confirm } = usePopup();
  const { toast } = useToast();
  const [handover, setHandover] = useState(false);
  const state = STATE_TEXT[payments.state] ?? STATE_TEXT.no_owner;

  const run = (body, title, message) => async () => {
    await payoutsRequest(guildId, body);
    toast(title, message, { type: "success" });
    router.refresh();
  };

  const claim = () =>
    confirm({
      title: "Receive this server's payments?",
      description: payments.owner
        ? `New sales will be paid to your Stripe account instead of ${payments.owner.name || "the current account"}. Orders already paid stay where they are.`
        : "New sales in this server will be paid to your Stripe account.",
      confirmText: "Use my account",
      cancelText: "Cancel",
      progressText: "Linking your Stripe account. If the terms appear, accept them and this continues on its own.",
      destructive: Boolean(payments.owner),
      onConfirm: run({ action: "claim", confirm: true }, "Payouts linked", "New sales in this server are paid to you."),
    });

  const cancelHandover = () =>
    confirm({
      title: "Cancel the handover?",
      description: "Payouts keep going to you.",
      confirmText: "Cancel handover",
      cancelText: "Keep it",
      onConfirm: run({ action: "cancel" }, "Handover cancelled", "Payouts keep going to you."),
    });

  const accept = () =>
    confirm({
      title: "Receive this server's payments?",
      description: "New sales will be paid to your Stripe account. You become the only account that can refund them or hand payouts on.",
      confirmText: "Accept",
      cancelText: "Not now",
      progressText: "Linking your Stripe account. If the terms appear, accept them and this continues on its own.",
      onConfirm: run({ action: "accept" }, "Payouts are yours", "New sales in this server are paid to you."),
    });

  const decline = () =>
    confirm({
      title: "Decline the handover?",
      description: "Payouts stay with the current account.",
      confirmText: "Decline",
      cancelText: "Back",
      destructive: true,
      onConfirm: run({ action: "decline" }, "Handover declined", "Nothing changed."),
    });

  const stripeLink = (label) => (
    <Link
      href="/dash/payouts"
      className="inline-flex justify-center rounded-xl bg-[#611aa8] px-4 py-2.5 text-sm font-bold text-white transition-colors duration-200 hover:bg-[#7a2bcc]"
    >
      {label}
    </Link>
  );

  let action = null;
  if (payments.isOwner) {
    if (payments.state !== "ready") {
      action = stripeLink(payments.state === "stripe_incomplete" ? "Finish Stripe setup" : "Connect Stripe");
    } else if (!payments.pendingTo) {
      action = <Button onClick={() => setHandover(true)}>Hand over</Button>;
    }
  } else if (payments.canAccept) {
    action = (
      <div className="flex gap-2">
        <Button onClick={decline}>Decline</Button>
        <Button variant="primary" onClick={accept}>
          Accept payouts
        </Button>
      </div>
    );
  } else if (payments.canClaim) {
    action = payments.youHaveStripe ? (
      <Button variant={payments.owner ? "dangerGhost" : "primary"} onClick={claim}>
        {payments.owner ? "Move payouts to me" : "Receive payments here"}
      </Button>
    ) : (
      stripeLink("Connect Stripe first")
    );
  }

  return (
    <div className="rounded-2xl border border-white/10 bg-[#0d0a12] p-6 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Payouts</h2>
          <p className="mt-1 text-sm font-medium text-white/50">The Stripe account that receives money from /buy in this server.</p>
        </div>
        <Badge tone={state.tone}>{state.label}</Badge>
      </div>

      <div className="mt-6 flex flex-col gap-4 rounded-xl border border-white/10 bg-white/5 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar person={payments.owner} />
          <div className="min-w-0">
            <p className="truncate font-bold text-white">
              {payments.owner ? payments.owner.name || "Unnamed account" : "Nobody"}
              {payments.isOwner && <span className="ml-2 text-xs font-medium text-white/40">(you)</span>}
            </p>
            <p className="text-xs font-medium text-white/40">{state.text}</p>
          </div>
        </div>
        {action}
      </div>

      {payments.pendingTo && (
        <div className="mt-3 flex flex-col gap-3 rounded-xl border border-[#b66dff]/25 bg-[#b66dff]/5 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <Avatar person={payments.pendingTo} />
            <p className="min-w-0 text-sm font-medium text-white/70">
              {payments.isOwner ? (
                <>
                  Waiting for <span className="font-bold text-white">{payments.pendingTo.name || "them"}</span> to accept.
                </>
              ) : (
                "This handover is waiting for you."
              )}
              {payments.pendingExpiresAt && (
                <span className="block text-xs text-white/40">
                  Expires {new Date(payments.pendingExpiresAt).toLocaleDateString()}
                </span>
              )}
            </p>
          </div>
          {payments.isOwner && <Button onClick={cancelHandover}>Cancel handover</Button>}
        </div>
      )}

      <p className="mt-3 text-xs font-medium text-white/40">
        {payments.isOwner
          ? "Only you can refund orders paid to your account or hand payouts to someone else. Server managers can still edit products, orders and settings."
          : payments.canClaim
            ? "As the Discord server owner you choose which account receives payments. Server managers cannot change this."
            : "Payouts, refunds and handovers are limited to the account that receives payments. You can still manage products, deliveries and settings."}
      </p>

      {Array.isArray(payments.events) && <PayoutHistory events={payments.events} />}

      {payments.isOwner && (
        <HandoverModal
          open={handover}
          onClose={() => setHandover(false)}
          guildId={guildId}
          onDone={() => {
            setHandover(false);
            toast("Handover sent", "Payouts move once they accept.", { type: "success" });
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
