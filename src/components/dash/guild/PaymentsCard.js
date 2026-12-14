"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { legalFetch } from "@/lib/legal-client";

import Modal from "@/components/ui/Modal";
import { Panel } from "@/components/dash/ui";
import { buttonClass } from "@/components/ui/styles";
import { Badge, Button, Field, Notice, inputClass } from "@/components/ui/controls";
import { usePopup } from "@/components/PopupContext";
import { useToast } from "@/components/ToastContext";
import { useT } from "@/components/i18n/I18nProvider";
import { msg } from "@/lib/i18n";

const STATE_TEXT = {
  ready: { tone: "success", label: msg("Ready"), text: msg("Card payments land directly in this Stripe account.") },
  no_stripe: { tone: "warning", label: msg("Stripe not connected"), text: msg("This account has not connected Stripe, so /buy is blocked.") },
  stripe_incomplete: { tone: "warning", label: msg("Setup unfinished"), text: msg("Stripe still needs details before it accepts payments.") },
  no_owner: { tone: "warning", label: msg("Not linked"), text: msg("No account receives payments for this server yet.") },
};

const UNNAMED = "Unnamed account";
const DELETED = "Deleted account";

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
    <span className="h-10 w-10 shrink-0 rounded-full border border-qp-line bg-white/5" />
  );
}

function stayingTitle(t, count, owner, isOwner) {
  if (isOwner) return t.n(count, "{count} role subscription stay on your Stripe account", "{count} role subscriptions stay on your Stripe account");
  if (owner?.name) return t.n(count, "{count} role subscription stay on {name}'s Stripe account", "{count} role subscriptions stay on {name}'s Stripe account", { name: owner.name });
  return t.n(count, "{count} role subscription stay on the current account's Stripe account", "{count} role subscriptions stay on the current account's Stripe account");
}

function stayingNote(t, count, owner) {
  if (owner?.name) return t.n(count, "{count} role subscription keep renewing on {name}'s Stripe account, because Stripe cannot move subscriptions.", "{count} role subscriptions keep renewing on {name}'s Stripe account, because Stripe cannot move subscriptions.", { name: owner.name });
  return t.n(count, "{count} role subscription keep renewing on the current account's Stripe account, because Stripe cannot move subscriptions.", "{count} role subscriptions keep renewing on the current account's Stripe account, because Stripe cannot move subscriptions.");
}

function StayingSubscriptions({ staying, owner, isOwner, guildId }) {
  const t = useT();
  if (!staying?.length) return null;
  const link = (
    <Link href={`/dash/guilds/${encodeURIComponent(guildId)}?tab=subscriptions`} className="font-semibold text-white underline decoration-white/25 underline-offset-2">
      {t("Subscriptions")}
    </Link>
  );
  return (
    <div className="mt-3 flex flex-col gap-3">
      <Notice tone="warning" title={stayingTitle(t, staying.length, owner, isOwner)}>
        {isOwner
          ? t("Stripe cannot move a subscription to another account. After a handover these keep renewing and paying your Stripe account, and only that account can cancel or refund them. To end them, cancel them in {link} first.", { link })
          : owner?.name
            ? t("Stripe cannot move a subscription to another account. After a handover these keep renewing and paying {name}'s Stripe account, and only that account can cancel or refund them. To end them, cancel them in {link} first.", { name: owner.name, link })
            : t("Stripe cannot move a subscription to another account. After a handover these keep renewing and paying the current account's Stripe account, and only that account can cancel or refund them. To end them, cancel them in {link} first.", { link })}
      </Notice>
      <ul className="divide-y divide-white/5 rounded-qp-control border border-qp-line bg-white/5">
        {staying.slice(0, 10).map((sub) => (
          <li key={sub.id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <span className="min-w-0 truncate text-sm font-semibold text-white">
              {sub.product}{" "}
              <span className="font-medium text-white/45">
                {sub.interval === "year"
                  ? t("{amount} / year", { amount: t.money(sub.amount, sub.currency) })
                  : t("{amount} / month", { amount: t.money(sub.amount, sub.currency) })}
              </span>
            </span>
            <span className="shrink-0 font-mono text-[11px] text-white/45">{sub.discordUserId}</span>
          </li>
        ))}
        {staying.length > 10 && (
          <li className="px-4 py-3 text-xs font-medium text-white/40">{t("and {count} more", { count: staying.length - 10 })}</li>
        )}
      </ul>
    </div>
  );
}

function HandoverModal({ open, onClose, guildId, onDone, staying = 0 }) {
  const t = useT();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [understood, setUnderstood] = useState(false);
  const valid = /^\d{15,25}$/.test(value) && (staying === 0 || understood);

  const submit = async (event) => {
    event?.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      await payoutsRequest(guildId, { action: "offer", discordUserId: value, ...(staying ? { confirmSubscriptions: true } : {}) });
      setValue("");
      onDone();
    } catch (failure) {
      setError(t.api(failure.message, "Something went wrong. Try again."));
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
      title={t("Hand over payouts")}
      description={t("They accept from this page, so they need Manage Server in this Discord server and a finished Stripe account. Nothing changes until they accept. Orders already paid stay with you.")}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t("Cancel")}
          </Button>
          <Button variant="primary" onClick={submit} busy={busy} disabled={!valid}>
            {t("Send handover")}
          </Button>
        </>
      }
    >
      <form onSubmit={submit}>
        <Field
          label={t("Their Discord user ID")}
          hint={t("In Discord turn on Developer Mode, then right click the person and pick Copy User ID.")}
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
        {staying > 0 && (
          <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-qp-control border border-amber-400/30 bg-amber-400/[0.06] p-4">
            <input
              type="checkbox"
              checked={understood}
              onChange={(event) => setUnderstood(event.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-qp-accent-strong"
            />
            <span className="text-sm font-medium text-white/70">
              {t.n(staying, "I understand that {count} role subscription keep renewing on my Stripe account after the handover, and only I can cancel or refund them.", "I understand that {count} role subscriptions keep renewing on my Stripe account after the handover, and only I can cancel or refund them.")}
            </span>
          </label>
        )}
      </form>
    </Modal>
  );
}

const eventTime = (t, iso) => `${t.date(iso, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }, "en-US")} UTC`;

function actorName(t, person) {
  if (!person) return t("by::Someone");
  if (person.you) return t("by::You");
  if (!person.name || person.name === UNNAMED) return t("by::Unnamed account");
  if (person.name === DELETED) return t("by::Deleted account");
  return person.name;
}

function otherName(t, person) {
  if (!person) return t("of::someone");
  if (person.you) return t("of::you");
  if (!person.name || person.name === UNNAMED) return t("of::Unnamed account");
  if (person.name === DELETED) return t("of::Deleted account");
  return person.name;
}

function eventText(t, { action, actor, from, to }) {
  const names = { actor: actorName(t, actor), from: otherName(t, from), to: otherName(t, to) };
  if (action === "claim") {
    return from ? t("{actor} moved payouts from {from} to {to}.", names) : t("{actor} linked payouts to {to}.", names);
  }
  if (action === "offer") return t("{actor} offered payouts to {to}.", names);
  if (action === "cancel") return t("{actor} cancelled the handover to {to}.", names);
  if (action === "accept") return t("{actor} accepted payouts from {from}.", names);
  if (action === "decline") return t("{actor} declined the handover from {from}.", names);
  if (action === "expire") return t("The handover to {to} expired.", names);
  if (action === "release") return t("Payouts were released because the account receiving them was deleted.");
  return t("Payouts changed.");
}

function PayoutHistory({ events }) {
  const t = useT();
  return (
    <div className="mt-6">
      <h3 className="text-sm font-semibold text-white">{t("Recent changes")}</h3>
      <p className="mt-1 text-xs font-medium text-white/40">
        {t("Every claim, handover and response for this server's payouts. Only you and the Discord server owner can see this.")}
      </p>
      {events.length ? (
        <ul className="mt-3 divide-y divide-white/5 rounded-qp-control border border-qp-line bg-white/5">
          {events.map((event) => (
            <li key={event.id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-sm font-medium text-white/70">{eventText(t, event)}</span>
              <time dateTime={event.createdAt} className="shrink-0 text-xs font-medium text-white/40">
                {eventTime(t, event.createdAt)}
              </time>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 rounded-qp-control border border-qp-line bg-white/5 px-4 py-3 text-sm font-medium text-white/40">
          {t("No payout changes yet.")}
        </p>
      )}
    </div>
  );
}

export default function PaymentsCard({ guildId, payments }) {
  const t = useT();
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

  const staying = Array.isArray(payments.staying) ? payments.staying.length : 0;
  const withNote = (text) => (staying ? `${text} ${stayingNote(t, staying, payments.owner)}` : text);

  const claim = () =>
    confirm({
      title: t("Receive this server's payments?"),
      description: payments.owner
        ? withNote(
            payments.owner.name
              ? t("New sales will be paid to your Stripe account instead of {name}. Orders already paid stay where they are.", { name: payments.owner.name })
              : t("New sales will be paid to your Stripe account instead of the current account. Orders already paid stay where they are.")
          )
        : t("New sales in this server will be paid to your Stripe account."),
      confirmText: t("Use my account"),
      cancelText: t("Cancel"),
      progressText: t("Linking your Stripe account. If the terms appear, accept them and this continues on its own."),
      destructive: Boolean(payments.owner),
      onConfirm: run(
        { action: "claim", confirm: true, ...(staying ? { confirmSubscriptions: true } : {}) },
        t("Payouts linked"),
        t("New sales in this server are paid to you.")
      ),
    });

  const cancelHandover = () =>
    confirm({
      title: t("Cancel the handover?"),
      description: t("Payouts keep going to you."),
      confirmText: t("Cancel handover"),
      cancelText: t("Keep it"),
      onConfirm: run({ action: "cancel" }, t("Handover cancelled"), t("Payouts keep going to you.")),
    });

  const accept = () =>
    confirm({
      title: t("Receive this server's payments?"),
      description: withNote(t("New sales will be paid to your Stripe account. You become the only account that can refund them or hand payouts on.")),
      confirmText: t("Accept"),
      cancelText: t("Not now"),
      progressText: t("Linking your Stripe account. If the terms appear, accept them and this continues on its own."),
      onConfirm: run({ action: "accept", ...(staying ? { confirmSubscriptions: true } : {}) }, t("Payouts are yours"), t("New sales in this server are paid to you.")),
    });

  const decline = () =>
    confirm({
      title: t("Decline the handover?"),
      description: t("Payouts stay with the current account."),
      confirmText: t("Decline"),
      cancelText: t("Back"),
      destructive: true,
      onConfirm: run({ action: "decline" }, t("Handover declined"), t("Nothing changed.")),
    });

  const stripeLink = (label) => (
    <Link href="/dash/payouts" className={buttonClass("primary")}>
      {label}
    </Link>
  );

  let action = null;
  if (payments.isOwner) {
    if (payments.state !== "ready") {
      action = stripeLink(payments.state === "stripe_incomplete" ? t("Finish Stripe setup") : t("Connect Stripe"));
    } else if (!payments.pendingTo) {
      action = <Button onClick={() => setHandover(true)}>{t("Hand over")}</Button>;
    }
  } else if (payments.canAccept) {
    action = (
      <div className="flex gap-2">
        <Button onClick={decline}>{t("Decline")}</Button>
        <Button variant="primary" onClick={accept}>
          {t("Accept payouts")}
        </Button>
      </div>
    );
  } else if (payments.canClaim) {
    action = payments.youHaveStripe ? (
      <Button variant={payments.owner ? "dangerGhost" : "primary"} onClick={claim}>
        {payments.owner ? t("Move payouts to me") : t("Receive payments here")}
      </Button>
    ) : (
      stripeLink(t("Connect Stripe first"))
    );
  }

  return (
    <Panel
      id="guild-payouts"
      label={t("PAYOUTS")}
      title={t("Who gets paid")}
      description={t("The Stripe account that receives money from /buy in this server.")}
      actions={
        <Badge tone={state.tone} dot>
          {t(state.label)}
        </Badge>
      }
    >

      <div className="mt-6 flex flex-col gap-4 rounded-qp-control border border-qp-line bg-white/5 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar person={payments.owner} />
          <div className="min-w-0">
            <p className="truncate font-semibold text-white">
              {payments.owner ? payments.owner.name || t("Unnamed account") : t("Nobody")}
              {payments.isOwner && <span className="ml-2 text-xs font-medium text-white/40">{t("(you)")}</span>}
            </p>
            <p className="text-xs font-medium text-white/40">{t(state.text)}</p>
          </div>
        </div>
        {action}
      </div>

      {payments.pendingTo && (
        <div className="mt-3 flex flex-col gap-3 rounded-qp-control border border-qp-accent/25 bg-qp-accent/5 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <Avatar person={payments.pendingTo} />
            <p className="min-w-0 text-sm font-medium text-white/70">
              {payments.isOwner
                ? t("Waiting for {name} to accept.", { name: <span className="font-semibold text-white">{payments.pendingTo.name || t("them")}</span> })
                : t("This handover is waiting for you.")}
              {payments.pendingExpiresAt && (
                <span className="block text-xs text-white/40">
                  {t("Expires {date}", {
                    date: t.lang === "pl" ? t.date(payments.pendingExpiresAt) : new Date(payments.pendingExpiresAt).toLocaleDateString(),
                  })}
                </span>
              )}
            </p>
          </div>
          {payments.isOwner && <Button onClick={cancelHandover}>{t("Cancel handover")}</Button>}
        </div>
      )}

      {(payments.isOwner || payments.canAccept || payments.canClaim) && (
        <StayingSubscriptions staying={payments.staying} owner={payments.owner} isOwner={payments.isOwner} guildId={guildId} />
      )}

      <p className="mt-3 text-xs font-medium text-white/40">
        {payments.isOwner
          ? t("Only you can refund orders paid to your account or hand payouts to someone else. Server managers can still edit products, orders and settings.")
          : payments.canClaim
            ? t("As the Discord server owner you choose which account receives payments. Server managers cannot change this.")
            : t("Payouts, refunds and handovers are limited to the account that receives payments. You can still manage products, deliveries and settings.")}
      </p>

      {Array.isArray(payments.events) && <PayoutHistory events={payments.events} />}

      {payments.isOwner && (
        <HandoverModal
          open={handover}
          onClose={() => setHandover(false)}
          guildId={guildId}
          staying={staying}
          onDone={() => {
            setHandover(false);
            toast(t("Handover sent"), t("Payouts move once they accept."), { type: "success" });
            router.refresh();
          }}
        />
      )}
    </Panel>
  );
}
