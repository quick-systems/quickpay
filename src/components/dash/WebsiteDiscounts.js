"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import Modal from "@/components/ui/Modal";
import { Badge, Button, CopyButton, Field, Switch, inputClass } from "@/components/ui/controls";
import { Empty, Panel } from "@/components/dash/ui";
import { segmentClass, segmentGroupClass } from "@/components/ui/styles";
import { usePopup } from "@/components/PopupContext";
import { useToast } from "@/components/ToastContext";
import { CURRENCY_CODES, ZERO_DECIMAL } from "@/lib/currencies";
import { CODE_PATTERN, codeState } from "@/lib/discounts";
import { englishT, msg } from "@/lib/i18n";
import { useT } from "@/components/i18n/I18nProvider";
import { useSetup } from "@/components/dash/setup/useSetup";
import PlanNote from "@/components/dash/PlanNote";

const READABLE = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function randomCode(length = 8) {
  const bytes = new Uint32Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (value) => READABLE[value % READABLE.length]).join("");
}

const pad = (value) => String(value).padStart(2, "0");

function dateInputValue(value) {
  if (!value) return "";
  const date = new Date(value);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// The code works through the whole chosen day in the seller's own time zone, and from the start of its first day.
const endOfDay = (text) => (text ? new Date(`${text}T23:59:59`).toISOString() : null);
const startOfDay = (text) => (text ? new Date(`${text}T00:00:00`).toISOString() : null);

const FULL_ACCESS = { advancedCoupons: true, scheduledPromotions: true, upgrade: null };

const shortDate = (t, value) => t.date(value, { day: "numeric", month: "short", year: "numeric" });

export function discountText(code, t = englishT) {
  return code.kind === "amount" ? `-${t.money(code.amountOff, code.currency)}` : `-${code.percentOff}%`;
}

function formErrors(t, form, { editing, usedCount = 0 }) {
  const errors = {};
  if (!editing) {
    if (!form.code) errors.code = t("Enter a code");
    else if (!CODE_PATTERN.test(form.code)) errors.code = t("2 to 32 letters, numbers, - or _");
  }
  if (form.kind === "percent") {
    const percent = Number(form.percentOff);
    if (form.percentOff === "" || !Number.isInteger(percent) || percent < 1 || percent > 100) errors.value = t("Whole number from 1 to 100");
  } else {
    const amount = Number(String(form.amountOff).replace(",", "."));
    if (form.amountOff === "" || !Number.isFinite(amount) || amount <= 0) errors.value = t("Enter the amount to take off");
    else if (ZERO_DECIMAL.has(form.currency) && !Number.isInteger(amount)) errors.value = t("Whole {currency} only", { currency: form.currency });
  }
  if (form.maxUses !== "") {
    const uses = Number(form.maxUses);
    if (!Number.isInteger(uses) || uses < 1) errors.maxUses = t("Whole number above 0, or leave empty");
    else if (uses < usedCount) errors.maxUses = t.n(usedCount, "Already used {count} time", "Already used {count} times");
  }
  if (form.expires && !editing && new Date(`${form.expires}T23:59:59`) <= new Date()) errors.expires = t("Pick a day from today on");
  if (form.starts && form.expires && new Date(`${form.starts}T00:00:00`) >= new Date(`${form.expires}T23:59:59`)) errors.starts = t("Start before the last day");
  if (form.scope === "some" && form.productIds.length === 0) errors.products = t("Pick at least one product");
  return errors;
}

// Edits a discount code of a website or a Discord server: `url` is where it is saved. Options above the seller's
// plan stay available when the code already uses them (kept from an earlier plan), and are locked otherwise.
export function CodeModal({ url, buttons, code, defaultCurrency, access = FULL_ACCESS, onClose, onSaved }) {
  const t = useT();
  const editing = Boolean(code);
  const amountOpen = access.advancedCoupons || code?.kind === "amount";
  const scopeOpen = access.advancedCoupons || Boolean(code?.productIds?.length);
  const startOpen = access.scheduledPromotions || Boolean(code?.startsAt);
  const [form, setForm] = useState(() => ({
    code: code?.code ?? "",
    kind: code?.kind ?? "percent",
    percentOff: code?.kind === "percent" ? String(code.percentOff) : "",
    amountOff: code?.kind === "amount" ? String(code.amountOff) : "",
    currency: code?.currency ?? defaultCurrency,
    maxUses: code?.maxUses === null || code?.maxUses === undefined ? "" : String(code.maxUses),
    expires: dateInputValue(code?.expiresAt),
    starts: dateInputValue(code?.startsAt),
    scope: code?.productIds?.length ? "some" : "all",
    productIds: code?.productIds ?? [],
  }));
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const errors = formErrors(t, form, { editing, usedCount: code?.usedCount ?? 0 });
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
    const payload = {
      kind: form.kind,
      ...(form.kind === "percent" ? { percentOff: Number(form.percentOff) } : { amountOff: form.amountOff, currency: form.currency }),
      maxUses: form.maxUses === "" ? null : Number(form.maxUses),
      expiresAt: endOfDay(form.expires),
      ...(startOpen ? { startsAt: form.starts && form.starts !== dateInputValue(code?.startsAt) ? startOfDay(form.starts) : form.starts ? code.startsAt : null } : {}),
      productIds: form.scope === "some" ? form.productIds : [],
      ...(editing ? {} : { code: form.code }),
    };
    try {
      const response = await fetch(url, {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await response.json().catch(() => ({ error: true }));
      if (body.error || !body.code) {
        setError(t.api(body.message, "Could not save the code. Try again."));
      } else {
        onSaved(body.code, editing);
        return;
      }
    } catch {
      setError(t("Could not reach quickpay. Check your connection and try again."));
    }
    setBusy(false);
  };

  const toggleProduct = (id) =>
    set({ productIds: form.productIds.includes(id) ? form.productIds.filter((item) => item !== id) : [...form.productIds, id] });

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      size="md"
      title={editing ? t("Edit {name}", { name: code.code }) : t("New discount code")}
      description={
        editing
          ? t.n(code.usedCount, "Used {count} time. Checkouts already open keep the price they started with.", "Used {count} times. Checkouts already open keep the price they started with.")
          : t("Buyers type it in the checkout popup, on your site and on product pages.")
      }
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t("Cancel")}
          </Button>
          <Button variant="primary" onClick={save} busy={busy} disabled={submitted && Object.keys(errors).length > 0}>
            {editing ? t("Save changes") : t("Create code")}
          </Button>
        </>
      }
    >
      <form onSubmit={save} noValidate className="flex flex-col gap-5">
        {!editing && (
          <Field label={t("Code")} error={show("code")} hint={t("Saved in capitals. Buyers can type it in any case.")}>
            {({ id, invalid, describedBy }) => (
              <div className="flex gap-2">
                <input
                  id={id}
                  data-autofocus
                  value={form.code}
                  onChange={(event) => set({ code: event.target.value.toUpperCase().replace(/\s/g, "") })}
                  aria-invalid={invalid || undefined}
                  aria-describedby={describedBy}
                  maxLength={32}
                  placeholder="SUMMER20"
                  autoComplete="off"
                  spellCheck={false}
                  className={`${inputClass} min-w-0 font-mono uppercase`}
                />
                <Button size="sm" variant="ghost" className="shrink-0 self-center" onClick={() => set({ code: randomCode() })}>
                  {t("Generate")}
                </Button>
              </div>
            )}
          </Field>
        )}

        <div className="flex flex-col gap-2">
          <span className="text-sm font-semibold text-white">{t("Discount")}</span>
          <div className={`${segmentGroupClass} self-start`} role="radiogroup" aria-label={t("Discount type")}>
            {[
              ["percent", t("Percent")],
              ["amount", t("Fixed amount")],
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={form.kind === value}
                disabled={value === "amount" && !amountOpen}
                onClick={() => set({ kind: value })}
                className={segmentClass(form.kind === value)}
              >
                {label}
              </button>
            ))}
          </div>
          {!access.advancedCoupons && (
            <PlanNote className="text-xs">{t("Fixed amounts and codes for chosen products come with the {plan} plan. Percent codes work on every plan.", { plan: access.upgrade ?? "Pro" })}</PlanNote>
          )}
          {form.kind === "percent" ? (
            <Field error={show("value")} className="max-w-[10rem]">
              {({ id, invalid, describedBy }) => (
                <div className="relative">
                  <input
                    id={id}
                    aria-label={t("Percent off")}
                    value={form.percentOff}
                    onChange={(event) => set({ percentOff: event.target.value.replace(/[^0-9]/g, "").slice(0, 3) })}
                    aria-invalid={invalid || undefined}
                    aria-describedby={describedBy}
                    inputMode="numeric"
                    placeholder="20"
                    className={`${inputClass} pr-8 tabular-nums`}
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-white/30">%</span>
                </div>
              )}
            </Field>
          ) : (
            <div className="grid max-w-xs grid-cols-[minmax(0,1fr)_6.5rem] gap-2">
              <Field error={show("value")}>
                {({ id, invalid, describedBy }) => (
                  <input
                    id={id}
                    aria-label={t("Amount off")}
                    value={form.amountOff}
                    onChange={(event) => set({ amountOff: event.target.value.replace(/[^0-9.,]/g, "").slice(0, 10) })}
                    aria-invalid={invalid || undefined}
                    aria-describedby={describedBy}
                    inputMode="decimal"
                    placeholder={ZERO_DECIMAL.has(form.currency) ? "500" : "5.00"}
                    className={`${inputClass} tabular-nums`}
                  />
                )}
              </Field>
              <Field>
                {({ id }) => (
                  <select id={id} aria-label={t("Currency")} value={form.currency} onChange={(event) => set({ currency: event.target.value })} className={inputClass}>
                    {CURRENCY_CODES.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            </div>
          )}
          {form.kind === "amount" && <p className="text-xs font-medium text-white/45">{t("A fixed amount only works on products priced in {currency}.", { currency: form.currency })}</p>}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t("Max uses")} optional error={show("maxUses")} hint={t("Empty means no limit.")}>
            {({ id, invalid, describedBy }) => (
              <input
                id={id}
                value={form.maxUses}
                onChange={(event) => set({ maxUses: event.target.value.replace(/[^0-9]/g, "").slice(0, 7) })}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
                inputMode="numeric"
                placeholder={t("Unlimited")}
                className={inputClass}
              />
            )}
          </Field>
          <Field label={t("Last day")} optional error={show("expires")} hint={t("Works until the end of this day, your time.")}>
            {({ id, invalid, describedBy }) => (
              <input
                id={id}
                type="date"
                value={form.expires}
                onChange={(event) => set({ expires: event.target.value })}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
                className={`${inputClass} [color-scheme:dark]`}
              />
            )}
          </Field>
          <Field
            label={t("First day")}
            optional
            error={show("starts")}
            hint={startOpen ? t("Works from the start of this day. Before it, buyers are told it is not active yet.") : t("Scheduled codes come with the {plan} plan.", { plan: access.upgrade ?? "Pro" })}
          >
            {({ id, invalid, describedBy }) => (
              <input
                id={id}
                type="date"
                value={form.starts}
                disabled={!startOpen}
                onChange={(event) => set({ starts: event.target.value })}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
                className={`${inputClass} [color-scheme:dark] disabled:opacity-50`}
              />
            )}
          </Field>
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-sm font-semibold text-white">{t("Works on")}</span>
          <div className={`${segmentGroupClass} self-start`} role="radiogroup" aria-label={t("Products")}>
            {[
              ["all", t("Every product")],
              ["some", t("Chosen products")],
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={form.scope === value}
                disabled={value === "some" && (buttons.length === 0 || !scopeOpen)}
                onClick={() => set({ scope: value })}
                className={segmentClass(form.scope === value)}
              >
                {label}
              </button>
            ))}
          </div>
          {form.scope === "some" && (
            <fieldset className="qp-dash-enter flex flex-col gap-1 rounded-qp-control border border-qp-line bg-white/[0.02] p-2">
              <legend className="sr-only">{t("Products this code works for")}</legend>
              {buttons.map((button) => {
                const checked = form.productIds.includes(button.id);
                return (
                  <label
                    key={button.id}
                    className={`flex cursor-pointer items-center gap-3 rounded-qp-small px-3 py-2 text-sm font-medium transition-colors duration-200 ${checked ? "bg-white/5 text-white" : "text-white/60 hover:text-white"}`}
                  >
                    <input type="checkbox" checked={checked} onChange={() => toggleProduct(button.id)} className="h-4 w-4 shrink-0 accent-qp-accent" />
                    <span className="min-w-0 flex-1 truncate">{button.name}</span>
                    <span className="shrink-0 tabular-nums text-white/45">{t.money(button.price, button.currency)}</span>
                  </label>
                );
              })}
              {show("products") && (
                <p className="px-3 pb-1 text-xs font-medium text-red-400" role="alert">
                  {show("products")}
                </p>
              )}
            </fieldset>
          )}
        </div>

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

function Usage({ code }) {
  const t = useT();
  if (code.maxUses === null || code.maxUses === undefined) {
    return <span>{t("{count} used · no limit", { count: code.usedCount })}</span>;
  }
  const ratio = Math.min(1, code.maxUses > 0 ? code.usedCount / code.maxUses : 1);
  return (
    <span className="flex items-center gap-2">
      <span className="shrink-0">{t("{used} / {max} used", { used: code.usedCount, max: code.maxUses })}</span>
      <span
        className="h-1 w-20 overflow-hidden rounded-full bg-white/10"
        role="progressbar"
        aria-label={t("Uses")}
        aria-valuemin={0}
        aria-valuemax={code.maxUses}
        aria-valuenow={Math.min(code.usedCount, code.maxUses)}
      >
        <span className={`block h-full rounded-full ${ratio >= 1 ? "bg-white/30" : ratio >= 0.8 ? "bg-amber-300" : "bg-qp-accent"}`} style={{ width: `${ratio * 100}%` }} />
      </span>
    </span>
  );
}

export const STATE_BADGE = {
  off: { tone: "neutral", label: msg("Off") },
  scheduled: { tone: "accent", label: msg("code::Scheduled") },
  live: { tone: "success", label: msg("code::Active") },
  expired: { tone: "warning", label: msg("code::Ended") },
  used_up: { tone: "warning", label: msg("Used up") },
};

/** The status badge and the line under a code: uses, products, start and last day. Shared by websites and Discord. */
export function CodeDetails({ code, state, names }) {
  const t = useT();
  const scope = code.productIds?.length
    ? code.productIds.length === 1
      ? names.get(code.productIds[0]) ?? t.n(1, "{count} product", "{count} products")
      : t.n(code.productIds.length, "{count} product", "{count} products")
    : t("Every product");
  return (
    <>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="flex min-w-0 items-center gap-0.5">
          <span className="truncate font-mono text-sm font-semibold text-white">{code.code}</span>
          <CopyButton value={code.code} label={t("Copy {code}", { code: code.code })} />
        </span>
        <Badge tone="accent">{discountText(code, t)}</Badge>
        {STATE_BADGE[state] && <Badge tone={STATE_BADGE[state].tone}>{t(STATE_BADGE[state].label)}</Badge>}
      </div>
      <p className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-white/40">
        <Usage code={code} />
        <span className="min-w-0 truncate" title={scope}>
          {scope}
        </span>
        {code.startsAt && state === "scheduled" && <span>{t("Starts {date}", { date: shortDate(t, code.startsAt) })}</span>}
        {code.expiresAt && <span>{state === "expired" ? t("code::Ended {date}", { date: shortDate(t, code.expiresAt) }) : t("Until {date}", { date: shortDate(t, code.expiresAt) })}</span>}
      </p>
    </>
  );
}

export default function WebsiteDiscounts({ websiteId, codes: initialCodes, buttons, defaultCurrency = "PLN", access = FULL_ACCESS }) {
  const t = useT();
  const router = useRouter();
  const { confirm } = usePopup();
  const { toast } = useToast();
  const [source, setSource] = useState(initialCodes);
  const [codes, setCodes] = useState(initialCodes ?? []);
  const [editing, setEditing] = useState(null);
  const setup = useSetup("discount");
  const [toggling, setToggling] = useState(() => new Set());
  const [now] = useState(() => Date.now());

  if (initialCodes !== source) {
    setSource(initialCodes);
    setCodes(initialCodes ?? []);
  }

  const names = new Map(buttons.map((button) => [button.id, button.name]));
  const replace = (next) => setCodes((list) => list.map((item) => (item.id === next.id ? { ...item, ...next } : item)));

  const toggle = async (code, active) => {
    if (toggling.has(code.id)) return;
    setToggling((set) => new Set(set).add(code.id));
    replace({ id: code.id, active });
    try {
      const response = await fetch(`/api/websites/${websiteId}/codes/${code.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active }),
      });
      const body = await response.json().catch(() => ({ error: true }));
      if (body.error) {
        replace({ id: code.id, active: !active });
        toast(t("Could not update code"), t.api(body.message, "Try again in a moment."), { type: "error" });
      } else {
        toast(active ? t("Code turned on") : t("Code turned off"), active ? t("{code} works at checkout again.", { code: code.code }) : t("{code} no longer works at checkout.", { code: code.code }), { type: "success" });
        router.refresh();
      }
    } catch {
      replace({ id: code.id, active: !active });
      toast(t("Could not update code"), t("Check your connection and try again."), { type: "error" });
    }
    setToggling((set) => {
      const next = new Set(set);
      next.delete(code.id);
      return next;
    });
  };

  const remove = (code) =>
    confirm({
      title: t("Delete this code?"),
      description: t("{code} stops working at checkout right away. Sales made with it keep the code in your history. This cannot be undone.", { code: <b>{code.code}</b> }),
      confirmText: t("Delete code"),
      cancelText: t("Keep it"),
      destructive: true,
      onConfirm: async () => {
        let body;
        try {
          const response = await fetch(`/api/websites/${websiteId}/codes/${code.id}`, { method: "DELETE" });
          body = await response.json().catch(() => ({ error: true }));
        } catch {
          throw new Error(t("Could not reach quickpay. Check your connection and try again."));
        }
        if (body.error) throw new Error(t.api(body.message, "Could not delete the code."));
        setCodes((list) => list.filter((item) => item.id !== code.id));
        toast(t("Code deleted"), t("{code} no longer works.", { code: code.code }));
        router.refresh();
      },
    });

  const saved = (code, wasEditing) => {
    if (wasEditing) replace(code);
    else setCodes((list) => [code, ...list]);
    setEditing(null);
    toast(wasEditing ? t("Code updated") : t("Code created"), t("{code} gives {discount} off.", { code: code.code, discount: discountText(code, t).slice(1) }), { type: "success" });
    router.refresh();
  };

  return (
    <Panel
      id="website-discounts"
      label={t("DISCOUNT CODES")}
      title={t("Codes buyers can enter")}
      description={t("The checkout popup shows a code field once this website has a code that is on. Codes work on the embedded buttons and on product pages.")}
      actions={
        <Button variant="primary" onClick={setup.start}>
          {t("New code")}
        </Button>
      }
    >
      <div className="mt-6 min-w-0">
        {codes.length === 0 ? (
          <Empty
            title={t("No discount codes yet")}
            action={
              <Button variant="primary" onClick={setup.start}>
                {t("Create a code")}
              </Button>
            }
          >
            {t("Take a percent or a fixed amount off, for every product or only some, with an optional limit and last day.")}
          </Empty>
        ) : (
          <ul className="grid min-w-0 grid-cols-1 gap-2">
            {codes.map((code) => {
              const state = codeState(code, new Date(now));
              const muted = state !== "live";
              return (
                <li
                  key={code.id}
                  className={`flex min-w-0 flex-col gap-3 rounded-qp-control border bg-white/[0.03] p-4 transition-colors duration-200 sm:flex-row sm:items-center sm:justify-between ${
                    muted ? "border-dashed border-qp-line" : "border-qp-line hover:border-white/20"
                  }`}
                >
                  <div className={`flex min-w-0 flex-1 flex-col gap-1.5 ${muted ? "opacity-60" : ""}`}>
                    <CodeDetails code={code} state={state} names={names} />
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Switch
                      size="sm"
                      on={code.active}
                      disabled={toggling.has(code.id)}
                      onChange={(next) => toggle(code, next)}
                      label={code.active ? t("Turn off {code}", { code: code.code }) : t("Turn on {code}", { code: code.code })}
                    />
                    <Button size="sm" onClick={() => setEditing(code)}>
                      {t("Edit")}
                    </Button>
                    <Button size="sm" variant="dangerGhost" onClick={() => remove(code)}>
                      {t("Delete")}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {codes.length > 0 && (
        <p className="mt-4 text-xs font-medium text-white/40">
          {t("A use is held while a buyer has the checkout open, so a limited code is never used more times than you allow. The price never drops below the 2.00 minimum.")}
        </p>
      )}

      {editing && (
        <CodeModal
          key={editing.id}
          url={`/api/websites/${websiteId}/codes/${editing.id}`}
          access={access}
          buttons={buttons}
          code={codes.find((item) => item.id === editing.id) ?? editing}
          defaultCurrency={defaultCurrency}
          onClose={() => setEditing(null)}
          onSaved={saved}
        />
      )}
    </Panel>
  );
}
