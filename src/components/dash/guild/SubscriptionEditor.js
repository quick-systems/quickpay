"use client";

import { useId, useState } from "react";

import Modal from "@/components/ui/Modal";
import { Button, Field, Notice, Switch, inputClass } from "@/components/ui/controls";
import { usePopup } from "@/components/PopupContext";
import { useToast } from "@/components/ToastContext";
import { CURRENCIES, MIN_CHARGE_MINOR, ZERO_DECIMAL, fromMinorUnits, toMinorUnits } from "@/lib/currencies";
import RolePicker, { ROLE_ID_PATTERN } from "@/components/dash/guild/RolePicker";

const MAX = { name: 80, description: 300 };
const GRACE_CHIPS = [0, 3, 7, 14];
const FIELD_ORDER = ["name", "monthlyPrice", "currency", "yearlyPrice", "role", "graceDays"];
const sectionLabel = "font-mono text-[10px] uppercase tracking-[0.25em] text-white/40";

const priceDecimals = (currency) => (ZERO_DECIMAL.has(currency) ? 0 : 2);
const lowestPrice = (currency) => fromMinorUnits(MIN_CHARGE_MINOR, currency).toFixed(priceDecimals(currency));
const shownPrice = (value, currency) => {
  const number = Number(value);
  return value !== undefined && value !== null && Number.isFinite(number) ? number.toFixed(priceDecimals(currency)) : "";
};

function parsePrice(raw) {
  const text = String(raw ?? "").replace(/\s/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return NaN;
  return Number(text);
}

function toForm(product) {
  const p = product ?? {};
  const currency = p.currency ?? "PLN";
  return {
    name: p.name ?? "",
    description: p.description ?? "",
    monthlyPrice: shownPrice(p.monthlyPrice, currency),
    currency,
    yearly: p.yearlyPrice != null,
    yearlyPrice: shownPrice(p.yearlyPrice, currency),
    roleId: p.grantRoleId ?? "",
    graceDays: String(p.graceDays ?? 3),
    active: p.active ?? true,
  };
}

function toPayload(form) {
  return {
    name: form.name.trim(),
    description: form.description.trim() || null,
    monthlyPrice: parsePrice(form.monthlyPrice),
    yearlyPrice: form.yearly ? parsePrice(form.yearlyPrice) : null,
    currency: form.currency,
    grantRoleId: form.roleId.trim(),
    graceDays: Number(form.graceDays),
    active: form.active,
  };
}

function priceError(raw, currency) {
  const price = parsePrice(raw);
  if (!String(raw).trim()) return "Enter a price.";
  if (!Number.isFinite(price)) return "Use a number like 9.99 or 9,99.";
  if (toMinorUnits(price, currency) < MIN_CHARGE_MINOR) return `The lowest price is ${lowestPrice(currency)} ${currency}.`;
  if (priceDecimals(currency) === 0 && !Number.isInteger(price)) return `Use a whole number for ${currency}.`;
  if (price > 100000) return "The highest price is 100000.";
  return null;
}

function validate(form, { roles, rolesSynced, keepRoleId }) {
  const errors = {};
  if (!form.name.trim()) errors.name = "Give the subscription a name.";
  const monthly = priceError(form.monthlyPrice, form.currency);
  if (monthly) errors.monthlyPrice = monthly;
  if (form.yearly) {
    const yearly = priceError(form.yearlyPrice, form.currency);
    if (yearly) errors.yearlyPrice = yearly;
  }
  if (!CURRENCIES.some((c) => c.code === form.currency)) errors.currency = "Pick a currency.";
  const roleId = form.roleId.trim();
  if (!roleId) errors.role = rolesSynced ? "Pick the role subscribers get." : "Enter the role ID.";
  else if (!ROLE_ID_PATTERN.test(roleId)) errors.role = "A role ID is a number with 5 to 25 digits.";
  else if (rolesSynced && roleId !== keepRoleId) {
    const role = roles.find((candidate) => candidate.id === roleId);
    if (!role) errors.role = "Pick a role from the list.";
    else if (role.problem) errors.role = role.problem;
  }
  const grace = String(form.graceDays).trim();
  if (!/^\d+$/.test(grace) || Number(grace) > 30) errors.graceDays = "Use a whole number of days from 0 to 30.";
  return errors;
}

function fieldForServerMessage(message) {
  const text = String(message ?? "");
  if (/name/i.test(text)) return "name";
  if (/^monthly price/i.test(text)) return "monthlyPrice";
  if (/^yearly price/i.test(text)) return "yearlyPrice";
  if (/currency/i.test(text)) return "currency";
  if (/grace/i.test(text)) return "graceDays";
  if (/role/i.test(text)) return "role";
  return null;
}

function changedFields(before, after) {
  const changes = {};
  for (const key of Object.keys(after)) {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) changes[key] = after[key];
  }
  return changes;
}

function EditorDialog({ open, guildId, product, roles, rolesSynced, onClose, onSaved }) {
  const { confirm } = usePopup();
  const { toast } = useToast();
  const uid = useId();
  const ids = {
    form: `${uid}-form`,
    name: `${uid}-name`,
    description: `${uid}-description`,
    monthlyPrice: `${uid}-monthly`,
    currency: `${uid}-currency`,
    yearlyPrice: `${uid}-yearly`,
    role: `${uid}-role`,
    graceDays: `${uid}-grace`,
  };

  const isEdit = Boolean(product.id);
  const [initial] = useState(() => toForm(product));
  const [form, setForm] = useState(initial);
  const [showErrors, setShowErrors] = useState(false);
  const [serverError, setServerError] = useState(null);
  const [saving, setSaving] = useState(false);

  const keepRoleId = isEdit ? product.grantRoleId ?? null : null;
  const errors = showErrors ? validate(form, { roles, rolesSynced, keepRoleId }) : {};
  const errorFor = (key) => errors[key] ?? (serverError?.field === key ? serverError.message : null);
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);

  const update = (patch) => {
    setForm((current) => ({ ...current, ...patch }));
    setServerError((current) => (current?.field ? null : current));
  };

  const focusField = (key) => {
    requestAnimationFrame(() => {
      const node = document.getElementById(ids[key]);
      if (!node) return;
      node.scrollIntoView({ block: "center", behavior: "smooth" });
      node.focus({ preventScroll: true });
    });
  };

  const requestClose = () => {
    if (saving) return;
    if (!dirty) return onClose?.();
    confirm({
      title: "Discard changes?",
      description: isEdit ? "Your edits to this subscription are not saved." : "This subscription has not been saved yet.",
      confirmText: "Discard",
      cancelText: "Keep editing",
      destructive: true,
      onConfirm: () => onClose?.(),
    });
  };

  const submit = async (event) => {
    event?.preventDefault();
    if (saving) return;
    const found = validate(form, { roles, rolesSynced, keepRoleId });
    setShowErrors(true);
    const firstInvalid = FIELD_ORDER.find((key) => found[key]);
    if (firstInvalid) {
      focusField(firstInvalid);
      return;
    }
    const body = toPayload(form);
    let request;
    if (isEdit) {
      const changes = changedFields(toPayload(initial), body);
      if (Object.keys(changes).length === 0) {
        onClose?.();
        return;
      }
      request = { url: `/api/role-subscription-products/${product.id}`, method: "PATCH", body: changes };
    } else {
      request = { url: `/api/guilds/${guildId}/role-subscriptions`, method: "POST", body };
    }
    setSaving(true);
    setServerError(null);
    try {
      const response = await fetch(request.url, {
        method: request.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request.body),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data || data.error || !data.product) {
        const message = data?.message || "Could not save the subscription. Try again.";
        const field = fieldForServerMessage(message);
        setServerError({ field, message });
        setSaving(false);
        if (field) focusField(field);
        return;
      }
      const saved = data.product;
      toast(
        isEdit ? "Changes saved" : "Subscription created",
        isEdit ? saved.name : saved.active ? `${saved.name} is on sale in /buy.` : `${saved.name} is saved as paused.`,
        { type: "success" }
      );
      setSaving(false);
      onSaved?.(saved);
    } catch {
      setServerError({ field: null, message: "Could not reach quickpay. Check your connection and try again." });
      setSaving(false);
    }
  };

  const onFormKeyDown = (event) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      submit();
    }
  };

  const selectedRole = roles.find((role) => role.id === form.roleId.trim()) ?? null;
  const selectedProblem = rolesSynced && selectedRole?.problem && form.roleId.trim() === keepRoleId ? selectedRole.problem : null;
  const monthlyValue = parsePrice(form.monthlyPrice);
  const yearlyValue = parsePrice(form.yearlyPrice);
  const yearlyDiscount =
    form.yearly && Number.isFinite(monthlyValue) && Number.isFinite(yearlyValue) && monthlyValue > 0 && yearlyValue < monthlyValue * 12
      ? Math.round((1 - yearlyValue / (monthlyValue * 12)) * 100)
      : 0;
  const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || "");

  const blur = (key) => () => {
    const value = parsePrice(form[key]);
    const decimals = priceDecimals(form.currency);
    if (Number.isFinite(value) && (decimals > 0 || Number.isInteger(value))) update({ [key]: value.toFixed(decimals) });
  };

  return (
    <Modal
      open={open}
      onClose={requestClose}
      title={isEdit ? "Edit subscription" : "New subscription"}
      description={
        isEdit
          ? "Price changes apply to new subscribers. Current subscribers keep the price they signed up for."
          : "Members subscribe with /buy in your server and keep the role while they pay."
      }
      size="lg"
      busy={saving}
      footer={
        <>
          <span className="hidden text-xs font-medium text-white/40 sm:mr-auto sm:inline">{isMac ? "Cmd" : "Ctrl"} + Enter to save</span>
          <Button onClick={requestClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form={ids.form} busy={saving}>
            {isEdit ? "Save changes" : "Create subscription"}
          </Button>
        </>
      }
    >
      <form id={ids.form} noValidate onSubmit={submit} onKeyDown={onFormKeyDown} className="flex min-w-0 flex-col gap-8">
        {serverError && !serverError.field && (
          <div role="alert">
            <Notice tone="danger" title="Could not save the subscription">
              {serverError.message}
            </Notice>
          </div>
        )}

        <section className="flex flex-col gap-4" aria-labelledby={`${uid}-basics`}>
          <h3 id={`${uid}-basics`} className={sectionLabel}>
            Basics
          </h3>
          <Field id={ids.name} label="Name" error={errorFor("name")} counter={`${form.name.length}/${MAX.name}`} hint="Shown in /buy, on Stripe Checkout and on every invoice.">
            {({ id, invalid }) => (
              <input
                id={id}
                data-autofocus
                type="text"
                maxLength={MAX.name}
                autoComplete="off"
                placeholder="VIP membership"
                value={form.name}
                aria-invalid={invalid || undefined}
                onChange={(event) => update({ name: event.target.value })}
                className={inputClass}
              />
            )}
          </Field>
          <Field id={ids.description} label="Description" optional hint="A short line buyers see in /buy.">
            {({ id }) => (
              <textarea
                id={id}
                rows={2}
                maxLength={MAX.description}
                placeholder="Members-only channels, early access and a monthly giveaway."
                value={form.description}
                onChange={(event) => update({ description: event.target.value })}
                className={`${inputClass} resize-y`}
              />
            )}
          </Field>
        </section>

        <section className="flex flex-col gap-4" aria-labelledby={`${uid}-pricing`}>
          <h3 id={`${uid}-pricing`} className={sectionLabel}>
            Pricing
          </h3>
          <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-3 sm:grid-cols-[minmax(0,1fr)_8rem]">
            <Field id={ids.monthlyPrice} label="Price per month" error={errorFor("monthlyPrice")} hint={`From ${lowestPrice(form.currency)} up to 100000.`}>
              {({ id, invalid }) => (
                <input
                  id={id}
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="9.99"
                  value={form.monthlyPrice}
                  aria-invalid={invalid || undefined}
                  onChange={(event) => update({ monthlyPrice: event.target.value })}
                  onBlur={blur("monthlyPrice")}
                  className={`${inputClass} tabular-nums`}
                />
              )}
            </Field>
            <Field id={ids.currency} label="Currency" error={errorFor("currency")}>
              {({ id, invalid }) => (
                <select
                  id={id}
                  value={form.currency}
                  aria-invalid={invalid || undefined}
                  onChange={(event) => update({ currency: event.target.value })}
                  className={`${inputClass} cursor-pointer [&>option]:bg-[#0d0d0f]`}
                >
                  {CURRENCIES.map((currency) => (
                    <option key={currency.code} value={currency.code}>
                      {currency.code}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </div>
          <div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-bold text-white">Yearly price</p>
                <p className="mt-0.5 text-xs font-medium text-white/40">Let members pay once a year instead, usually for less.</p>
              </div>
              <Switch on={form.yearly} onChange={(yearly) => update({ yearly })} label="Yearly price" />
            </div>
            {form.yearly && (
              <Field
                id={ids.yearlyPrice}
                label="Price per year"
                error={errorFor("yearlyPrice")}
                hint={yearlyDiscount > 0 ? `${yearlyDiscount}% less than paying monthly for a year.` : `In ${form.currency}.`}
              >
                {({ id, invalid }) => (
                  <input
                    id={id}
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="99.00"
                    value={form.yearlyPrice}
                    aria-invalid={invalid || undefined}
                    onChange={(event) => update({ yearlyPrice: event.target.value })}
                    onBlur={blur("yearlyPrice")}
                    className={`${inputClass} tabular-nums sm:max-w-48`}
                  />
                )}
              </Field>
            )}
          </div>
        </section>

        <section className="flex flex-col gap-4" aria-labelledby={`${uid}-role`}>
          <h3 id={`${uid}-role`} className={sectionLabel}>
            Role
          </h3>
          <div className="flex flex-col gap-1.5">
            {rolesSynced && (
              <label htmlFor={ids.role} className="text-sm font-bold text-white">
                Role subscribers get
              </label>
            )}
            <RolePicker
              id={ids.role}
              roles={roles}
              rolesSynced={rolesSynced}
              value={form.roleId}
              invalid={Boolean(errorFor("role"))}
              disabled={saving}
              onChange={(roleId) => update({ roleId })}
            />
            {errorFor("role") && (
              <p className="text-xs font-medium text-red-400" role="alert">
                {errorFor("role")}
              </p>
            )}
            {!errorFor("role") && selectedProblem && (
              <p className="text-xs font-medium text-amber-300">The bot cannot hand out this role right now. {selectedProblem}</p>
            )}
            <p className="text-xs font-medium text-white/40">
              The bot adds it when the first payment clears and removes it when the subscription ends.
              {isEdit ? " A new role applies to new subscribers." : ""}
            </p>
          </div>
        </section>

        <section className="flex flex-col gap-4" aria-labelledby={`${uid}-failed`}>
          <h3 id={`${uid}-failed`} className={sectionLabel}>
            Failed renewals
          </h3>
          <div className="flex flex-col gap-2">
            <Field
              id={ids.graceDays}
              label="Grace period in days"
              error={errorFor("graceDays")}
              hint="When a renewal fails, Stripe retries the card. The member keeps the role this many days, then it is removed until they pay."
            >
              {({ id, invalid }) => (
                <input
                  id={id}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={30}
                  step={1}
                  value={form.graceDays}
                  aria-invalid={invalid || undefined}
                  onChange={(event) => update({ graceDays: event.target.value })}
                  className={`${inputClass} tabular-nums sm:max-w-40`}
                />
              )}
            </Field>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick grace periods">
              {GRACE_CHIPS.map((chip) => {
                const selected = String(form.graceDays).trim() === String(chip);
                return (
                  <button
                    key={chip}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => update({ graceDays: String(chip) })}
                    className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-bold outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-[#b66dff]/60 ${
                      selected
                        ? "border-[#b66dff]/40 bg-[#b66dff]/10 text-[#b66dff]"
                        : "border-white/10 text-white/50 hover:border-white/20 hover:text-white"
                    }`}
                  >
                    {chip === 0 ? "None" : `${chip} day${chip === 1 ? "" : "s"}`}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        <section className="flex flex-col gap-4" aria-labelledby={`${uid}-availability`}>
          <h3 id={`${uid}-availability`} className={sectionLabel}>
            Availability
          </h3>
          <div className="flex items-center justify-between gap-4 rounded-xl border border-white/10 bg-white/[0.03] p-4">
            <div className="min-w-0">
              <p className="text-sm font-bold text-white">On sale</p>
              <p className="mt-0.5 text-xs font-medium text-white/40">
                {form.active ? "Listed in /buy." : "Paused. New members cannot subscribe; current subscribers keep renewing."}
              </p>
            </div>
            <Switch on={form.active} onChange={(active) => update({ active })} label="On sale" />
          </div>
        </section>
      </form>
    </Modal>
  );
}

export default function SubscriptionEditor(props) {
  const { product, open } = props;
  const [session, setSession] = useState({ raw: product, shown: product, version: 0 });
  if (product !== session.raw) {
    setSession({
      raw: product,
      shown: product ?? session.shown,
      version: product ? session.version + 1 : session.version,
    });
  }
  const current = product ?? session.shown;
  if (!current) return null;
  return (
    <EditorDialog
      key={session.version}
      {...props}
      roles={Array.isArray(props.roles) ? props.roles : []}
      product={current}
      open={Boolean(open && product)}
    />
  );
}
