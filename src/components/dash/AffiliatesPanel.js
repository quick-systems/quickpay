"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import Modal from "@/components/ui/Modal";
import { Badge, Button, CopyButton, Field, Switch, inputClass } from "@/components/ui/controls";
import { Empty, MoneyLines, Panel, Section, textLinkClass } from "@/components/dash/ui";
import { labelClass, tableHeadClass } from "@/components/ui/styles";
import { usePopup } from "@/components/PopupContext";
import { useToast } from "@/components/ToastContext";
import { useT } from "@/components/i18n/I18nProvider";
import { useSetup } from "@/components/dash/setup/useSetup";
import { msg } from "@/lib/i18n";
import { AFFILIATE_CODE_PATTERN, AFFILIATE_NAME_MAX, COOKIE_DAYS_MAX, COOKIE_DAYS_MIN, HOLD_DAYS_MAX, HOLD_DAYS_MIN, PAYOUT_NOTE_MAX, minorToMajor } from "@/lib/affiliates";
import PlanNote from "@/components/dash/PlanNote";

const READABLE = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function codeFromName(name) {
  const base = String(name ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "")
    .slice(0, 12);
  const bytes = new Uint32Array(2);
  crypto.getRandomValues(bytes);
  return `${base || "PARTNER"}${Array.from(bytes, (value) => READABLE[value % READABLE.length]).join("")}`;
}

const DAY = { day: "numeric", month: "short", year: "numeric" };

export function Money({ lines }) {
  const t = useT();
  if (!lines?.length) return <span className="font-medium text-white/35">{t("None yet")}</span>;
  return <MoneyLines lines={lines} t={t} />;
}

export const STATUS = {
  unpaid: { tone: "accent", label: msg("commission::Unpaid") },
  paid: { tone: "success", label: msg("commission::Paid") },
  void: { tone: "neutral", label: msg("Refunded") },
  overpaid: { tone: "warning", label: msg("Refunded after payout") },
  reversed: { tone: "danger", label: msg("Dispute lost") },
};

// Where a referral's commission stands: pending inside the hold, approved after it, reversed when nothing is owed.
export const STATE = {
  pending: { tone: "neutral", label: msg("commission::Pending") },
  approved: { tone: "accent", label: msg("commission::Approved") },
  reversed: { tone: "danger", label: msg("commission::Reversed") },
};

// What the seller recorded paying against a referral.
export const PAYMENT = {
  paid: { tone: "success", label: msg("commission::Paid") },
  partially_paid: { tone: "warning", label: msg("commission::Partly paid") },
  overpaid: { tone: "warning", label: msg("Refunded after payout") },
};

const SIGNAL = {
  refunds: msg("Many refunds"),
  flagged: msg("Flagged sales"),
  visits: msg("Many visits per sale"),
};

const SIGNAL_HINT = {
  refunds: msg("A large share of this affiliate's sales were refunded or lost in a dispute."),
  flagged: msg("Some sales looked like the affiliate or you bought through the affiliate's own link or code."),
  visits: msg("Many link visits for very few sales. Worth a look, it may be nothing."),
};

export function SignalBadges({ signals }) {
  const t = useT();
  if (!signals?.length) return null;
  return signals.map((signal) => (
    <span key={signal.key} title={t(SIGNAL_HINT[signal.key])}>
      <Badge tone="warning">{t(SIGNAL[signal.key])}</Badge>
    </span>
  ));
}

function affiliateErrors(form, editing) {
  const errors = {};
  if (!form.name.trim()) errors.name = msg("Give the affiliate a name");
  if (!editing && !AFFILIATE_CODE_PATTERN.test(form.code)) errors.code = msg("2 to 32 letters, numbers, - or _");
  const percent = Number(String(form.commissionPercent).replace(",", "."));
  if (form.commissionPercent === "" || !Number.isFinite(percent) || percent <= 0 || percent > 100 || !/^\d{1,3}([.,]\d{1,2})?$/.test(form.commissionPercent)) {
    errors.commissionPercent = msg("Above 0 and up to 100, with up to 2 decimals");
  }
  if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errors.email = msg("Enter a valid email, or leave it empty");
  return errors;
}

function AffiliateModal({ affiliate, onClose, onSaved }) {
  const t = useT();
  const editing = Boolean(affiliate);
  const [form, setForm] = useState({
    name: affiliate?.name ?? "",
    code: affiliate?.code ?? "",
    commissionPercent: affiliate ? String(affiliate.commissionPercent) : "",
    email: affiliate?.email ?? "",
  });
  const [codeTouched, setCodeTouched] = useState(editing);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const errors = affiliateErrors(form, editing);
  const show = (key) => (submitted && errors[key] ? t(errors[key]) : null);

  const set = (patch) => {
    setForm((value) => ({ ...value, ...patch }));
    setError(null);
  };

  const save = async (event) => {
    event?.preventDefault();
    setSubmitted(true);
    if (busy || Object.keys(errors).length) return;
    setBusy(true);
    try {
      const payload = { name: form.name, commissionPercent: form.commissionPercent.replace(",", "."), email: form.email.trim(), ...(editing ? {} : { code: form.code }) };
      const response = await fetch(editing ? `/api/affiliates/${affiliate.id}` : "/api/affiliates", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await response.json().catch(() => ({ error: true }));
      if (body.error || !body.affiliate) {
        setError(t.api(body.message, "Could not save the affiliate. Try again."));
      } else {
        onSaved(body.affiliate, editing);
        return;
      }
    } catch {
      setError(t("Could not reach quickpay. Check your connection and try again."));
    }
    setBusy(false);
  };

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      size="sm"
      title={editing ? t("Edit {name}", { name: affiliate.name }) : t("New affiliate")}
      description={editing ? t("A new commission rate counts for sales from now on. Earlier sales keep the rate they were made at.") : t("They get a link and a code. Sales that come through either earn them commission.")}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t("Cancel")}
          </Button>
          <Button variant="primary" onClick={save} busy={busy} disabled={submitted && Object.keys(errors).length > 0}>
            {editing ? t("Save changes") : t("Add affiliate")}
          </Button>
        </>
      }
    >
      <form onSubmit={save} noValidate className="flex flex-col gap-4">
        <Field label={t("Name")} error={show("name")} counter={`${form.name.length}/${AFFILIATE_NAME_MAX}`}>
          {({ id, invalid, describedBy }) => (
            <input
              id={id}
              data-autofocus
              value={form.name}
              maxLength={AFFILIATE_NAME_MAX}
              onChange={(event) => {
                const name = event.target.value;
                set(codeTouched ? { name } : { name, code: name.trim() ? codeFromName(name) : "" });
              }}
              aria-invalid={invalid || undefined}
              aria-describedby={describedBy}
              placeholder={t("Alex from the YouTube channel")}
              autoComplete="off"
              className={inputClass}
            />
          )}
        </Field>
        {!editing && (
          <Field label={t("Code")} error={show("code")} hint={t("Goes in their link as ?ref=CODE, and buyers can type it at checkout. It cannot be changed later.")}>
            {({ id, invalid, describedBy }) => (
              <input
                id={id}
                value={form.code}
                maxLength={32}
                onChange={(event) => {
                  setCodeTouched(true);
                  set({ code: event.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, "") });
                }}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
                placeholder="ALEX"
                autoComplete="off"
                spellCheck={false}
                className={`${inputClass} font-mono uppercase`}
              />
            )}
          </Field>
        )}
        <Field label={t("Commission")} error={show("commissionPercent")} hint={t("A share of what the buyer paid, after refunds.")}>
          {({ id, invalid, describedBy }) => (
            <div className="relative max-w-[10rem]">
              <input
                id={id}
                value={form.commissionPercent}
                onChange={(event) => set({ commissionPercent: event.target.value.replace(/[^0-9.,]/g, "").slice(0, 6) })}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
                inputMode="decimal"
                placeholder="10"
                className={`${inputClass} pr-8 tabular-nums`}
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-white/30">%</span>
            </div>
          )}
        </Field>
        <Field label={t("Their quickpay email")} optional error={show("email")} hint={t("If they sign in to quickpay with this email, they see their own sales and commission.")}>
          {({ id, invalid, describedBy }) => (
            <input
              id={id}
              type="email"
              value={form.email}
              onChange={(event) => set({ email: event.target.value })}
              aria-invalid={invalid || undefined}
              aria-describedby={describedBy}
              placeholder="alex@example.com"
              autoComplete="off"
              className={inputClass}
            />
          )}
        </Field>
        {error && (
          <p role="alert" className="rounded-qp-control border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-300">
            {error}
          </p>
        )}
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  );
}

function PayoutModal({ affiliate, onClose, onSaved }) {
  const t = useT();
  const [currency, setCurrency] = useState(affiliate.owed[0]?.currency ?? "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const line = affiliate.owed.find((item) => item.currency === currency);

  const save = async (event) => {
    event?.preventDefault();
    if (busy || !line) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/affiliates/${affiliate.id}/payouts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currency, note }),
      });
      const body = await response.json().catch(() => ({ error: true }));
      if (body.error || !body.payout) {
        setError(t.api(body.message, "Could not record the payout. Try again."));
        setBusy(false);
        return;
      }
      onSaved(body.payout);
    } catch {
      setError(t("Could not reach quickpay. Check your connection and try again."));
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      size="sm"
      title={t("Mark {name} as paid", { name: affiliate.name })}
      description={t("Pay them first, by bank transfer, PayPal or however you agreed. This only records it, no money moves through quickpay.")}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t("Cancel")}
          </Button>
          <Button variant="primary" onClick={save} busy={busy} disabled={!line}>
            {line ? t("Mark {amount} as paid", { amount: t.money(line.amount, line.currency) }) : t("Mark as paid")}
          </Button>
        </>
      }
    >
      <form onSubmit={save} noValidate className="flex flex-col gap-4">
        {affiliate.owed.length > 1 ? (
          <Field label={t("Currency")}>
            {({ id }) => (
              <select id={id} value={currency} onChange={(event) => setCurrency(event.target.value)} className={inputClass}>
                {affiliate.owed.map((item) => (
                  <option key={item.currency} value={item.currency}>
                    {t.money(item.amount, item.currency)} ({item.currency})
                  </option>
                ))}
              </select>
            )}
          </Field>
        ) : (
          <div className="rounded-qp-control border border-qp-line bg-white/[0.03] px-4 py-3">
            <p className={labelClass}>{t("OWED")}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-white">{line ? t.money(line.amount, line.currency) : t("Nothing")}</p>
          </div>
        )}
        <Field label={t("Note")} optional hint={t("For your records, for example the transfer reference.")} counter={`${note.length}/${PAYOUT_NOTE_MAX}`}>
          {({ id }) => (
            <input id={id} value={note} maxLength={PAYOUT_NOTE_MAX} onChange={(event) => setNote(event.target.value)} placeholder={t("PayPal, 12 Dec")} autoComplete="off" className={inputClass} />
          )}
        </Field>
        {error && (
          <p role="alert" className="rounded-qp-control border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-300">
            {error}
          </p>
        )}
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  );
}

export function LinkList({ links, code }) {
  const t = useT();
  return (
    <div className="qp-menu-in mt-4 flex min-w-0 flex-col gap-2 rounded-qp-control border border-qp-line bg-black/40 p-4">
      <p className={labelClass}>{t("REFERRAL LINKS")}</p>
      {links.length === 0 ? (
        <p className="text-xs font-medium text-white/45">
          {t("Add {param} to any page of your site, or publish a product page to get a ready made link.", {
            param: <span className="font-mono text-white/70">?ref={code}</span>,
          })}
        </p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {links.map((link) => (
            <li key={link.url} className="flex min-w-0 items-center gap-1 rounded-qp-small border border-qp-line bg-white/5 py-1 pl-3 pr-1">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold text-white/80">{link.label}</span>
                <span className="block truncate font-mono text-[11px] text-white/45" title={link.url}>
                  {link.url}
                </span>
              </span>
              <CopyButton value={link.url} label={t("Copy the link for {label}", { label: link.label })} />
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs font-medium text-white/40">
        {t("Buyers can also type {code} in the code field of the checkout.", { code: <span className="font-mono text-white/70">{code}</span> })}
      </p>
    </div>
  );
}

// Status column: where the commission stands, what was recorded as paid, and why a referral was reversed.
function ReferralBadges({ row }) {
  const t = useT();
  if (!row.state) {
    const status = STATUS[row.status] ?? STATUS.unpaid;
    return <Badge tone={status.tone}>{t(status.label)}</Badge>;
  }
  const state = STATE[row.state] ?? STATE.pending;
  const payment = PAYMENT[row.payment];
  return (
    <span className="flex flex-wrap justify-end gap-1">
      <span title={row.state === "pending" ? t("Approved from {date}", { date: t.date(row.approvedFrom, DAY) }) : undefined}>
        <Badge tone={state.tone}>{t(state.label)}</Badge>
      </span>
      {row.flag && <Badge tone="warning">{row.flag === "self_referral" ? t("Self-referral") : t("Flagged")}</Badge>}
      {!row.flag && row.lostDispute && <Badge tone="danger">{t("Dispute lost")}</Badge>}
      {payment && <Badge tone={payment.tone}>{t(payment.label)}</Badge>}
    </span>
  );
}

export function ReferralList({ rows, showAffiliate = true, empty, onReview = null }) {
  const t = useT();
  if (!rows.length) return <Empty title={t("No referred sales yet")}>{empty}</Empty>;
  return (
    <div className="min-w-0 overflow-hidden rounded-qp-panel border border-qp-line bg-qp-surface">
      <div className={`hidden grid-cols-[7rem_minmax(0,1fr)_7rem_7rem_11rem] gap-4 border-b border-qp-line px-5 py-3 md:grid ${tableHeadClass}`}>
        <span>{t("DATE")}</span>
        <span>{t("SALE")}</span>
        <span className="text-right">{t("AMOUNT")}</span>
        <span className="text-right">{t("COMMISSION")}</span>
        <span className="text-right">{t("STATUS")}</span>
      </div>
      <ul className="divide-y divide-white/5">
        {rows.map((row) => {
          return (
            <li key={row.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 px-5 py-3 text-sm md:grid-cols-[7rem_minmax(0,1fr)_7rem_7rem_11rem] md:items-center">
              <span className="order-3 text-xs font-medium text-white/45 md:order-none">{t.date(row.createdAt, DAY)}</span>
              <span className="order-1 min-w-0 md:order-none">
                <span className="block truncate font-semibold text-white">{row.product ?? t("Sale")}</span>
                <span className="block truncate text-xs font-medium text-white/40">
                  {showAffiliate && row.affiliate ? `${row.affiliate} · ` : ""}
                  {row.source === "code" ? t("typed code") : t("link")}
                </span>
              </span>
              <span className="order-4 text-right text-xs font-medium tabular-nums text-white/55 md:order-none md:text-sm">
                {t.money(row.sale, row.currency)}
                {row.refunded && <span className="block text-[11px] text-white/35">{t("after refund")}</span>}
              </span>
              <span className="order-2 text-right font-semibold tabular-nums text-white md:order-none">{t.money(row.commission, row.currency)}</span>
              <span className="order-5 col-span-2 flex flex-col items-end gap-1 md:order-none md:col-span-1">
                <ReferralBadges row={row} />
                {onReview && (row.flag || row.state !== "reversed") && (
                  <button type="button" onClick={() => onReview(row)} className={`text-xs ${textLinkClass}`}>
                    {row.flag ? t("Clear flag") : t("Flag")}
                  </button>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function WindowSetting({ initial }) {
  const t = useT();
  const router = useRouter();
  const { toast } = useToast();
  const [saved, setSaved] = useState(String(initial));
  const [days, setDays] = useState(String(initial));
  const [busy, setBusy] = useState(false);
  const value = Number(days);
  const error = !Number.isInteger(value) || value < COOKIE_DAYS_MIN || value > COOKIE_DAYS_MAX ? t("{min} to {max} days", { min: COOKIE_DAYS_MIN, max: COOKIE_DAYS_MAX }) : null;

  const save = async (event) => {
    event.preventDefault();
    if (busy || error || days === saved) return;
    setBusy(true);
    try {
      const response = await fetch("/api/affiliates/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cookieDays: value }),
      });
      const body = await response.json().catch(() => ({ error: true }));
      if (body.error) {
        toast(t("Could not save"), t.api(body.message, "Try again in a moment."), { type: "error" });
      } else {
        setSaved(String(body.cookieDays));
        toast(t("Window saved"), t.n(body.cookieDays, "Referral links now count for {count} day.", "Referral links now count for {count} days."), { type: "success" });
        router.refresh();
      }
    } catch {
      toast(t("Could not save"), t("Check your connection and try again."), { type: "error" });
    }
    setBusy(false);
  };

  return (
    <Panel
      id="affiliate-window"
      label={t("ATTRIBUTION")}
      title={t("How long a link counts")}
      description={t("The first referral link a buyer opens is remembered on that site for this many days. A code typed at checkout always wins over a remembered link.")}
    >
      <form onSubmit={save} noValidate className="mt-6 flex flex-wrap items-start gap-3">
        <Field error={days !== saved ? error : null} className="w-40">
          {({ id, invalid, describedBy }) => (
            <div className="relative">
              <input
                id={id}
                aria-label={t("Days a referral link counts")}
                value={days}
                onChange={(event) => setDays(event.target.value.replace(/[^0-9]/g, "").slice(0, 3))}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
                inputMode="numeric"
                className={`${inputClass} pr-14 tabular-nums`}
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-white/30">{t("days")}</span>
            </div>
          )}
        </Field>
        <Button type="submit" busy={busy} disabled={Boolean(error) || days === saved}>
          {t("Save")}
        </Button>
      </form>
    </Panel>
  );
}

function HoldSetting({ initial }) {
  const t = useT();
  const router = useRouter();
  const { toast } = useToast();
  const [saved, setSaved] = useState(String(initial));
  const [days, setDays] = useState(String(initial));
  const [busy, setBusy] = useState(false);
  const value = Number(days);
  const error = days === "" || !Number.isInteger(value) || value < HOLD_DAYS_MIN || value > HOLD_DAYS_MAX ? t("{min} to {max} days", { min: HOLD_DAYS_MIN, max: HOLD_DAYS_MAX }) : null;

  const save = async (event) => {
    event.preventDefault();
    if (busy || error || days === saved) return;
    setBusy(true);
    try {
      const response = await fetch("/api/affiliates/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ holdDays: value }),
      });
      const body = await response.json().catch(() => ({ error: true }));
      if (body.error) {
        toast(t("Could not save"), t.api(body.message, "Try again in a moment."), { type: "error" });
      } else {
        setSaved(String(body.holdDays));
        toast(t("Hold period saved"), t.n(body.holdDays, "Commission is approved {count} day after a sale.", "Commission is approved {count} days after a sale."), { type: "success" });
        router.refresh();
      }
    } catch {
      toast(t("Could not save"), t("Check your connection and try again."), { type: "error" });
    }
    setBusy(false);
  };

  return (
    <Panel
      id="affiliate-hold"
      label={t("HOLD PERIOD")}
      title={t("When commission counts as approved")}
      description={t("Commission stays pending this many days after a sale, while refunds and disputes are still likely. Only approved commission can be marked as paid. 0 approves it right away.")}
    >
      <form onSubmit={save} noValidate className="mt-6 flex flex-wrap items-start gap-3">
        <Field error={days !== saved ? error : null} className="w-40">
          {({ id, invalid, describedBy }) => (
            <div className="relative">
              <input
                id={id}
                aria-label={t("Days commission stays pending")}
                value={days}
                onChange={(event) => setDays(event.target.value.replace(/[^0-9]/g, "").slice(0, 2))}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
                inputMode="numeric"
                className={`${inputClass} pr-14 tabular-nums`}
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-white/30">{t("days")}</span>
            </div>
          )}
        </Field>
        <Button type="submit" busy={busy} disabled={Boolean(error) || days === saved}>
          {t("Save")}
        </Button>
      </form>
    </Panel>
  );
}

export default function AffiliatesPanel({ affiliates, cookieDays, holdDays = 14, hasPlaces, recent, payouts, compact = false, canManage = true, canAdd = true, upgrade = null }) {
  const t = useT();
  const router = useRouter();
  const { confirm } = usePopup();
  const { toast } = useToast();
  const [editing, setEditing] = useState(null);
  const setup = useSetup("affiliate");
  const [paying, setPaying] = useState(null);
  const [open, setOpen] = useState(null);
  const [toggling, setToggling] = useState(() => new Set());

  const review = (row) =>
    confirm({
      title: row.flag ? t("Clear the flag on this sale?") : t("Flag this sale?"),
      description: row.flag
        ? t("The commission counts again, pending or approved like any other sale. Do this when the buyer really was someone else.")
        : t("The commission drops to 0 until you clear the flag. Use it for a sale the affiliate made to themselves."),
      confirmText: row.flag ? t("Clear flag") : t("Flag sale"),
      cancelText: t("Cancel"),
      onConfirm: async () => {
        let body;
        try {
          const response = await fetch(`/api/affiliates/referrals/${row.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ flagged: !row.flag }),
          });
          body = await response.json().catch(() => ({ error: true }));
        } catch {
          throw new Error(t("Could not reach quickpay. Check your connection and try again."));
        }
        if (body.error) throw new Error(t.api(body.message, "Could not update the sale."));
        toast(row.flag ? t("Flag cleared") : t("Sale flagged"), row.flag ? t("The commission counts again.") : t("The commission is 0 until you clear the flag."), { type: "success" });
        router.refresh();
      },
    });

  const toggle = async (affiliate, active) => {
    if (toggling.has(affiliate.id)) return;
    setToggling((set) => new Set(set).add(affiliate.id));
    try {
      const response = await fetch(`/api/affiliates/${affiliate.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active }),
      });
      const body = await response.json().catch(() => ({ error: true }));
      if (body.error) toast(t("Could not update"), t.api(body.message, "Try again in a moment."), { type: "error" });
      else {
        toast(
          active ? t("Affiliate turned on") : t("Affiliate turned off"),
          active
            ? t("{name}'s link and code count again.", { name: affiliate.name })
            : t("New sales through {name}'s link or code no longer count. Their history stays.", { name: affiliate.name }),
          { type: "success" }
        );
        router.refresh();
      }
    } catch {
      toast(t("Could not update"), t("Check your connection and try again."), { type: "error" });
    }
    setToggling((set) => {
      const next = new Set(set);
      next.delete(affiliate.id);
      return next;
    });
  };

  const remove = (affiliate) =>
    confirm({
      title: t("Delete {name}?", { name: affiliate.name }),
      description: t("Their link and code stop counting right away. This cannot be undone."),
      confirmText: t("Delete affiliate"),
      cancelText: t("Keep them"),
      destructive: true,
      onConfirm: async () => {
        let body;
        try {
          const response = await fetch(`/api/affiliates/${affiliate.id}`, { method: "DELETE" });
          body = await response.json().catch(() => ({ error: true }));
        } catch {
          throw new Error(t("Could not reach quickpay. Check your connection and try again."));
        }
        if (body.error) throw new Error(t.api(body.message, "Could not delete the affiliate."));
        toast(t("Affiliate deleted"), t("{name} was removed.", { name: affiliate.name }));
        router.refresh();
      },
    });

  return (
    <>
      <Section
        id="affiliates"
        title={t("Your affiliates")}
        description={
          affiliates.length
            ? t.n(affiliates.length, "{count} affiliate. Sales on your website buttons and product pages count, Discord sales do not.", "{count} affiliates. Sales on your website buttons and product pages count, Discord sales do not.")
            : t("Sales on your website buttons and product pages can earn a partner commission. Discord sales do not count.")
        }
        action={
          canManage && canAdd && (
            <Button variant="primary" onClick={setup.start}>
              {t("New affiliate")}
            </Button>
          )
        }
      >
        {canManage && !canAdd && (
          <PlanNote>
            {affiliates.length
              ? t("Affiliates come with the {plan} plan. The affiliates you have keep earning commission and their ledger keeps updating with refunds and disputes; adding one or turning one back on needs {plan}.", { plan: upgrade ?? "Pro" })
              : t("Affiliates come with the {plan} plan: give partners their own link and code and track their commission.", { plan: upgrade ?? "Pro" })}
          </PlanNote>
        )}
        {affiliates.length === 0 ? (
          <Empty
            title={t("No affiliates yet")}
            action={
              canManage && canAdd && (
                <Button variant="primary" onClick={setup.start}>
                  {t("Add your first affiliate")}
                </Button>
              )
            }
          >
            {t("Give a creator or a partner their own link and code. Every sale that comes through it shows up here with their commission.")}
          </Empty>
        ) : (
          <ul className="grid min-w-0 grid-cols-1 gap-2">
            {affiliates.map((affiliate) => {
              const expanded = open === affiliate.id;
              return (
                <li key={affiliate.id} className={`min-w-0 rounded-qp-panel border bg-qp-surface p-4 transition-colors duration-200 sm:p-5 ${affiliate.active ? (expanded ? "border-qp-accent/30" : "border-qp-line") : "border-dashed border-qp-line"}`}>
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
                    <div className={`min-w-0 flex-1 ${affiliate.active ? "" : "opacity-60"}`}>
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <span className="truncate font-semibold text-white">{affiliate.name}</span>
                        <span className="flex items-center">
                          <span className="font-mono text-xs font-semibold text-qp-accent-text">{affiliate.code}</span>
                          <CopyButton value={affiliate.code} label={t("Copy {code}", { code: affiliate.code })} />
                        </span>
                        <Badge tone="accent">{affiliate.commissionPercent}%</Badge>
                        {affiliate.linked && <Badge tone="success">{t("Has a quickpay account")}</Badge>}
                        {!affiliate.active && <Badge>{t("Off")}</Badge>}
                        <SignalBadges signals={affiliate.signals} />
                      </div>
                      {affiliate.email && <p className="mt-1 truncate text-xs font-medium text-white/40">{affiliate.email}</p>}
                    </div>
                    <dl className="grid grid-cols-2 gap-4 text-xs sm:grid-cols-5 lg:w-[36rem]">
                      <div>
                        <dt className="font-medium text-white/45">{t("Sales")}</dt>
                        <dd className="mt-1 text-sm font-semibold tabular-nums text-white">{affiliate.sales}</dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="font-medium text-white/45">{t("commission::Pending")}</dt>
                        <dd className="mt-1 text-sm font-semibold tabular-nums text-white/70">
                          <Money lines={affiliate.pending} />
                        </dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="font-medium text-white/45">{t("commission::Reversed")}</dt>
                        <dd className="mt-1 text-sm font-semibold tabular-nums text-white/70">
                          <Money lines={affiliate.reversed} />
                        </dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="font-medium text-white/45">{t("commission::Paid")}</dt>
                        <dd className="mt-1 text-sm font-semibold tabular-nums text-white/70">
                          <Money lines={affiliate.paid} />
                        </dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="font-medium text-white/45">{t("Approved, not paid")}</dt>
                        <dd className={`mt-1 text-sm font-semibold tabular-nums ${affiliate.owed.length ? "text-qp-accent-text" : "text-white/60"}`}>
                          <Money lines={affiliate.owed} />
                        </dd>
                      </div>
                    </dl>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <Switch size="sm" on={affiliate.active} disabled={!canManage || toggling.has(affiliate.id) || (!affiliate.active && !canAdd)} onChange={(next) => toggle(affiliate, next)} label={affiliate.active ? t("Turn off {name}", { name: affiliate.name }) : t("Turn on {name}", { name: affiliate.name })} />
                      <Button size="sm" variant={expanded ? "primary" : "secondary"} aria-expanded={expanded} onClick={() => setOpen(expanded ? null : affiliate.id)}>
                        {t("Links")}
                      </Button>
                      {canManage && affiliate.owed.length > 0 && (
                        <Button size="sm" onClick={() => setPaying(affiliate)}>
                          {t("Mark as paid")}
                        </Button>
                      )}
                      {canManage && (
                        <Button size="sm" onClick={() => setEditing(affiliate)}>
                          {t("Edit")}
                        </Button>
                      )}
                      {canManage && affiliate.history === 0 && (
                        <Button size="sm" variant="dangerGhost" onClick={() => remove(affiliate)}>
                          {t("Delete")}
                        </Button>
                      )}
                    </div>
                  </div>
                  {expanded && <LinkList links={affiliate.links} code={affiliate.code} />}
                </li>
              );
            })}
          </ul>
        )}
        {affiliates.length > 0 && !hasPlaces && (
          <p className="text-xs font-medium text-white/40">
            {t("Referral links need somewhere to point. {link}.", {
              link: (
                <Link href="/dash/websites" className={textLinkClass}>
                  {t("Add a website or publish a product page")}
                </Link>
              ),
            })}
          </p>
        )}
      </Section>

      {affiliates.length > 0 && (
        <Section
          id="commissions"
          title={t("Latest commissions")}
          description={t("Commission is worked out from what the buyer paid, and goes down when you refund. A lost dispute cancels it. A sale the affiliate or you made through their own link or code is flagged with no commission until you clear it.")}
        >
          <ReferralList rows={recent} onReview={canManage ? review : null} empty={t("Sales through an affiliate's link or code show up here.")} />
        </Section>
      )}

      {payouts.length > 0 && (
        <Section id="affiliate-payouts" title={t("Payouts you recorded")}>
          <ul className="divide-y divide-white/5 overflow-hidden rounded-qp-panel border border-qp-line bg-qp-surface">
            {payouts.map((payout) => (
              <li key={payout.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                <span className="min-w-0">
                  <span className="block font-semibold text-white">{payout.affiliate ?? t("Affiliate")}</span>
                  <span className="block truncate text-xs font-medium text-white/40">
                    {t.date(payout.createdAt, DAY)}
                    {payout.note ? ` · ${payout.note}` : ""}
                  </span>
                </span>
                <span className="font-semibold tabular-nums text-white">{t.money(payout.amount, payout.currency)}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {!compact && canManage && <WindowSetting initial={cookieDays} />}
      {!compact && canManage && <HoldSetting initial={holdDays} />}

      {editing && (
        <AffiliateModal
          key={editing.id}
          affiliate={editing}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            setEditing(null);
            toast(t("Affiliate updated"), t("{name} is saved.", { name: saved.name }), { type: "success" });
            router.refresh();
          }}
        />
      )}
      {paying && (
        <PayoutModal
          key={paying.id}
          affiliate={paying}
          onClose={() => setPaying(null)}
          onSaved={(payout) => {
            setPaying(null);
            toast(
              t("Payout recorded"),
              t("{amount} marked as paid to {name}.", { amount: t.money(minorToMajor(payout.amountMinor, payout.currency), payout.currency), name: paying.name }),
              { type: "success" }
            );
            router.refresh();
          }}
        />
      )}
    </>
  );
}
