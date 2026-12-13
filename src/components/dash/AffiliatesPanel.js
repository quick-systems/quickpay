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
import { formatMoney } from "@/lib/currencies";
import { AFFILIATE_CODE_PATTERN, AFFILIATE_NAME_MAX, COOKIE_DAYS_MAX, COOKIE_DAYS_MIN, PAYOUT_NOTE_MAX, minorToMajor } from "@/lib/affiliates";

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

const dayFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

export function Money({ lines }) {
  if (!lines?.length) return <span className="font-medium text-white/35">None yet</span>;
  return <MoneyLines lines={lines} />;
}

export const STATUS = {
  unpaid: { tone: "accent", label: "Unpaid" },
  paid: { tone: "success", label: "Paid" },
  void: { tone: "neutral", label: "Refunded" },
  overpaid: { tone: "warning", label: "Refunded after payout" },
  reversed: { tone: "danger", label: "Dispute lost" },
};

function affiliateErrors(form, editing) {
  const errors = {};
  if (!form.name.trim()) errors.name = "Give the affiliate a name";
  if (!editing && !AFFILIATE_CODE_PATTERN.test(form.code)) errors.code = "2 to 32 letters, numbers, - or _";
  const percent = Number(String(form.commissionPercent).replace(",", "."));
  if (form.commissionPercent === "" || !Number.isFinite(percent) || percent <= 0 || percent > 100 || !/^\d{1,3}([.,]\d{1,2})?$/.test(form.commissionPercent)) {
    errors.commissionPercent = "Above 0 and up to 100, with up to 2 decimals";
  }
  if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errors.email = "Enter a valid email, or leave it empty";
  return errors;
}

function AffiliateModal({ affiliate, onClose, onSaved }) {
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
  const show = (key) => (submitted ? errors[key] ?? null : null);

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
        setError(body.message || "Could not save the affiliate. Try again.");
      } else {
        onSaved(body.affiliate, editing);
        return;
      }
    } catch {
      setError("Could not reach quickpay. Check your connection and try again.");
    }
    setBusy(false);
  };

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      size="sm"
      title={editing ? `Edit ${affiliate.name}` : "New affiliate"}
      description={editing ? "A new commission rate counts for sales from now on. Earlier sales keep the rate they were made at." : "They get a link and a code. Sales that come through either earn them commission."}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save} busy={busy} disabled={submitted && Object.keys(errors).length > 0}>
            {editing ? "Save changes" : "Add affiliate"}
          </Button>
        </>
      }
    >
      <form onSubmit={save} noValidate className="flex flex-col gap-4">
        <Field label="Name" error={show("name")} counter={`${form.name.length}/${AFFILIATE_NAME_MAX}`}>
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
              placeholder="Alex from the YouTube channel"
              autoComplete="off"
              className={inputClass}
            />
          )}
        </Field>
        {!editing && (
          <Field label="Code" error={show("code")} hint="Goes in their link as ?ref=CODE, and buyers can type it at checkout. It cannot be changed later.">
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
        <Field label="Commission" error={show("commissionPercent")} hint="A share of what the buyer paid, after refunds.">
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
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-bold text-white/30">%</span>
            </div>
          )}
        </Field>
        <Field label="Their quickpay email" optional error={show("email")} hint="If they sign in to quickpay with this email, they see their own sales and commission.">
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
          <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-300">
            {error}
          </p>
        )}
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  );
}

function PayoutModal({ affiliate, onClose, onSaved }) {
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
        setError(body.message || "Could not record the payout. Try again.");
        setBusy(false);
        return;
      }
      onSaved(body.payout);
    } catch {
      setError("Could not reach quickpay. Check your connection and try again.");
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      size="sm"
      title={`Mark ${affiliate.name} as paid`}
      description="Pay them first, by bank transfer, PayPal or however you agreed. This only records it, no money moves through quickpay."
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save} busy={busy} disabled={!line}>
            {line ? `Mark ${formatMoney(line.amount, line.currency)} as paid` : "Mark as paid"}
          </Button>
        </>
      }
    >
      <form onSubmit={save} noValidate className="flex flex-col gap-4">
        {affiliate.owed.length > 1 ? (
          <Field label="Currency">
            {({ id }) => (
              <select id={id} value={currency} onChange={(event) => setCurrency(event.target.value)} className={inputClass}>
                {affiliate.owed.map((item) => (
                  <option key={item.currency} value={item.currency}>
                    {formatMoney(item.amount, item.currency)} ({item.currency})
                  </option>
                ))}
              </select>
            )}
          </Field>
        ) : (
          <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
            <p className={labelClass}>OWED</p>
            <p className="mt-1 text-2xl font-black tabular-nums text-white">{line ? formatMoney(line.amount, line.currency) : "Nothing"}</p>
          </div>
        )}
        <Field label="Note" optional hint="For your records, for example the transfer reference." counter={`${note.length}/${PAYOUT_NOTE_MAX}`}>
          {({ id }) => (
            <input id={id} value={note} maxLength={PAYOUT_NOTE_MAX} onChange={(event) => setNote(event.target.value)} placeholder="PayPal, 12 Dec" autoComplete="off" className={inputClass} />
          )}
        </Field>
        {error && (
          <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-300">
            {error}
          </p>
        )}
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  );
}

export function LinkList({ links, code }) {
  return (
    <div className="qp-menu-in mt-4 flex min-w-0 flex-col gap-2 rounded-xl border border-white/10 bg-black/40 p-4">
      <p className={labelClass}>REFERRAL LINKS</p>
      {links.length === 0 ? (
        <p className="text-xs font-medium text-white/45">
          Add <span className="font-mono text-white/70">?ref={code}</span> to any page of your site, or publish a product page to get a ready made link.
        </p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {links.map((link) => (
            <li key={link.url} className="flex min-w-0 items-center gap-1 rounded-lg border border-white/10 bg-white/5 py-1 pl-3 pr-1">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-bold text-white/80">{link.label}</span>
                <span className="block truncate font-mono text-[11px] text-white/45" title={link.url}>
                  {link.url}
                </span>
              </span>
              <CopyButton value={link.url} label={`Copy the link for ${link.label}`} />
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs font-medium text-white/40">
        Buyers can also type <span className="font-mono text-white/70">{code}</span> in the code field of the checkout.
      </p>
    </div>
  );
}

export function ReferralList({ rows, showAffiliate = true, empty }) {
  if (!rows.length) return <Empty title="No referred sales yet">{empty}</Empty>;
  return (
    <div className="min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-[#0d0d0f]">
      <div className={`hidden grid-cols-[7rem_minmax(0,1fr)_7rem_7rem_9rem] gap-4 border-b border-white/10 px-5 py-3 md:grid ${tableHeadClass}`}>
        <span>DATE</span>
        <span>SALE</span>
        <span className="text-right">AMOUNT</span>
        <span className="text-right">COMMISSION</span>
        <span className="text-right">STATUS</span>
      </div>
      <ul className="divide-y divide-white/5">
        {rows.map((row) => {
          const status = STATUS[row.status] ?? STATUS.unpaid;
          return (
            <li key={row.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 px-5 py-3 text-sm md:grid-cols-[7rem_minmax(0,1fr)_7rem_7rem_9rem] md:items-center">
              <span className="order-3 text-xs font-medium text-white/45 md:order-none">{dayFormat.format(new Date(row.createdAt))}</span>
              <span className="order-1 min-w-0 md:order-none">
                <span className="block truncate font-bold text-white">{row.product}</span>
                <span className="block truncate text-xs font-medium text-white/40">
                  {showAffiliate && row.affiliate ? `${row.affiliate} · ` : ""}
                  {row.source === "code" ? "typed code" : "link"}
                </span>
              </span>
              <span className="order-4 text-right text-xs font-medium tabular-nums text-white/55 md:order-none md:text-sm">
                {formatMoney(row.sale, row.currency)}
                {row.refunded && <span className="block text-[11px] text-white/35">after refund</span>}
              </span>
              <span className="order-2 text-right font-bold tabular-nums text-white md:order-none">{formatMoney(row.commission, row.currency)}</span>
              <span className="order-5 col-span-2 flex justify-end md:order-none md:col-span-1">
                <Badge tone={status.tone}>{status.label}</Badge>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function WindowSetting({ initial }) {
  const router = useRouter();
  const { toast } = useToast();
  const [saved, setSaved] = useState(String(initial));
  const [days, setDays] = useState(String(initial));
  const [busy, setBusy] = useState(false);
  const value = Number(days);
  const error = !Number.isInteger(value) || value < COOKIE_DAYS_MIN || value > COOKIE_DAYS_MAX ? `${COOKIE_DAYS_MIN} to ${COOKIE_DAYS_MAX} days` : null;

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
        toast("Could not save", body.message || "Try again in a moment.", { type: "error" });
      } else {
        setSaved(String(body.cookieDays));
        toast("Window saved", `Referral links now count for ${body.cookieDays} day${body.cookieDays === 1 ? "" : "s"}.`, { type: "success" });
        router.refresh();
      }
    } catch {
      toast("Could not save", "Check your connection and try again.", { type: "error" });
    }
    setBusy(false);
  };

  return (
    <Panel
      id="affiliate-window"
      label="ATTRIBUTION"
      title="How long a link counts"
      description="The first referral link a buyer opens is remembered on that site for this many days. A code typed at checkout always wins over a remembered link."
    >
      <form onSubmit={save} noValidate className="mt-6 flex flex-wrap items-start gap-3">
        <Field error={days !== saved ? error : null} className="w-40">
          {({ id, invalid, describedBy }) => (
            <div className="relative">
              <input
                id={id}
                aria-label="Days a referral link counts"
                value={days}
                onChange={(event) => setDays(event.target.value.replace(/[^0-9]/g, "").slice(0, 3))}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
                inputMode="numeric"
                className={`${inputClass} pr-14 tabular-nums`}
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-bold text-white/30">days</span>
            </div>
          )}
        </Field>
        <Button type="submit" busy={busy} disabled={Boolean(error) || days === saved}>
          Save
        </Button>
      </form>
    </Panel>
  );
}

export default function AffiliatesPanel({ affiliates, cookieDays, hasPlaces, recent, payouts, compact = false }) {
  const router = useRouter();
  const { confirm } = usePopup();
  const { toast } = useToast();
  const [editing, setEditing] = useState(null);
  const [creating, setCreating] = useState(false);
  const [paying, setPaying] = useState(null);
  const [open, setOpen] = useState(null);
  const [toggling, setToggling] = useState(() => new Set());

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
      if (body.error) toast("Could not update", body.message || "Try again in a moment.", { type: "error" });
      else {
        toast(active ? "Affiliate turned on" : "Affiliate turned off", active ? `${affiliate.name}'s link and code count again.` : `New sales through ${affiliate.name}'s link or code no longer count. Their history stays.`, { type: "success" });
        router.refresh();
      }
    } catch {
      toast("Could not update", "Check your connection and try again.", { type: "error" });
    }
    setToggling((set) => {
      const next = new Set(set);
      next.delete(affiliate.id);
      return next;
    });
  };

  const remove = (affiliate) =>
    confirm({
      title: `Delete ${affiliate.name}?`,
      description: "Their link and code stop counting right away. This cannot be undone.",
      confirmText: "Delete affiliate",
      cancelText: "Keep them",
      destructive: true,
      onConfirm: async () => {
        let body;
        try {
          const response = await fetch(`/api/affiliates/${affiliate.id}`, { method: "DELETE" });
          body = await response.json().catch(() => ({ error: true }));
        } catch {
          throw new Error("Could not reach quickpay. Check your connection and try again.");
        }
        if (body.error) throw new Error(body.message || "Could not delete the affiliate.");
        toast("Affiliate deleted", `${affiliate.name} was removed.`);
        router.refresh();
      },
    });

  return (
    <>
      <Section
        id="affiliates"
        title="Your affiliates"
        description={
          affiliates.length
            ? `${affiliates.length} affiliate${affiliates.length === 1 ? "" : "s"}. Sales on your website buttons and product pages count, Discord sales do not.`
            : "Sales on your website buttons and product pages can earn a partner commission. Discord sales do not count."
        }
        action={
          <Button variant="primary" onClick={() => setCreating(true)}>
            New affiliate
          </Button>
        }
      >
        {affiliates.length === 0 ? (
          <Empty
            title="No affiliates yet"
            action={
              <Button variant="primary" onClick={() => setCreating(true)}>
                Add your first affiliate
              </Button>
            }
          >
            Give a creator or a partner their own link and code. Every sale that comes through it shows up here with their commission.
          </Empty>
        ) : (
          <ul className="grid min-w-0 grid-cols-1 gap-2">
            {affiliates.map((affiliate) => {
              const expanded = open === affiliate.id;
              return (
                <li key={affiliate.id} className={`min-w-0 rounded-2xl border bg-[#0d0d0f] p-4 transition-colors duration-200 sm:p-5 ${affiliate.active ? (expanded ? "border-[#b66dff]/30" : "border-white/10") : "border-dashed border-white/10"}`}>
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
                    <div className={`min-w-0 flex-1 ${affiliate.active ? "" : "opacity-60"}`}>
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <span className="truncate font-bold text-white">{affiliate.name}</span>
                        <span className="flex items-center">
                          <span className="font-mono text-xs font-bold text-[#c99bff]">{affiliate.code}</span>
                          <CopyButton value={affiliate.code} label={`Copy ${affiliate.code}`} />
                        </span>
                        <Badge tone="accent">{affiliate.commissionPercent}%</Badge>
                        {affiliate.linked && <Badge tone="success">Has a quickpay account</Badge>}
                        {!affiliate.active && <Badge>Off</Badge>}
                      </div>
                      {affiliate.email && <p className="mt-1 truncate text-xs font-medium text-white/40">{affiliate.email}</p>}
                    </div>
                    <dl className="grid grid-cols-3 gap-4 text-xs lg:w-[24rem]">
                      <div>
                        <dt className="font-medium text-white/45">Sales</dt>
                        <dd className="mt-1 text-sm font-bold tabular-nums text-white">{affiliate.sales}</dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="font-medium text-white/45">Earned</dt>
                        <dd className="mt-1 text-sm font-bold tabular-nums text-white">
                          <Money lines={affiliate.earned} />
                        </dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="font-medium text-white/45">Owed</dt>
                        <dd className={`mt-1 text-sm font-bold tabular-nums ${affiliate.owed.length ? "text-[#c99bff]" : "text-white/60"}`}>
                          <Money lines={affiliate.owed} />
                        </dd>
                      </div>
                    </dl>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <Switch size="sm" on={affiliate.active} disabled={toggling.has(affiliate.id)} onChange={(next) => toggle(affiliate, next)} label={affiliate.active ? `Turn off ${affiliate.name}` : `Turn on ${affiliate.name}`} />
                      <Button size="sm" variant={expanded ? "primary" : "secondary"} aria-expanded={expanded} onClick={() => setOpen(expanded ? null : affiliate.id)}>
                        Links
                      </Button>
                      {affiliate.owed.length > 0 && (
                        <Button size="sm" onClick={() => setPaying(affiliate)}>
                          Mark as paid
                        </Button>
                      )}
                      <Button size="sm" onClick={() => setEditing(affiliate)}>
                        Edit
                      </Button>
                      {affiliate.history === 0 && (
                        <Button size="sm" variant="dangerGhost" onClick={() => remove(affiliate)}>
                          Delete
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
            Referral links need somewhere to point. <Link href="/dash/websites" className={textLinkClass}>Add a website or publish a product page</Link>.
          </p>
        )}
      </Section>

      {affiliates.length > 0 && (
        <Section id="commissions" title="Latest commissions" description="Commission is worked out from what the buyer paid, and goes down when you refund. A lost dispute cancels it.">
          <ReferralList rows={recent} empty="Sales through an affiliate's link or code show up here." />
        </Section>
      )}

      {payouts.length > 0 && (
        <Section id="affiliate-payouts" title="Payouts you recorded">
          <ul className="divide-y divide-white/5 overflow-hidden rounded-2xl border border-white/10 bg-[#0d0d0f]">
            {payouts.map((payout) => (
              <li key={payout.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                <span className="min-w-0">
                  <span className="block font-bold text-white">{payout.affiliate ?? "Affiliate"}</span>
                  <span className="block truncate text-xs font-medium text-white/40">
                    {dayFormat.format(new Date(payout.createdAt))}
                    {payout.note ? ` · ${payout.note}` : ""}
                  </span>
                </span>
                <span className="font-bold tabular-nums text-white">{formatMoney(payout.amount, payout.currency)}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {!compact && <WindowSetting initial={cookieDays} />}

      {(creating || editing) && (
        <AffiliateModal
          key={editing?.id ?? "new"}
          affiliate={editing}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSaved={(saved, wasEditing) => {
            setCreating(false);
            setEditing(null);
            toast(wasEditing ? "Affiliate updated" : "Affiliate added", wasEditing ? `${saved.name} is saved.` : `Share ${saved.code} or one of their links.`, { type: "success" });
            if (!wasEditing) setOpen(saved.id);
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
            toast("Payout recorded", `${formatMoney(minorToMajor(payout.amountMinor, payout.currency), payout.currency)} marked as paid to ${paying.name}.`, { type: "success" });
            router.refresh();
          }}
        />
      )}
    </>
  );
}
