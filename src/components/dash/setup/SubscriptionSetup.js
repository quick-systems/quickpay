"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import SetupWizard from "@/components/dash/setup/SetupWizard";
import { CopyRow, DoneHeader, PreviewFrame, Section, chipClass, send } from "@/components/dash/setup/parts";
import { DiscordPreview } from "@/components/dash/setup/previews";
import RolePicker, { ROLE_ID_PATTERN } from "@/components/dash/guild/RolePicker";
import { Field, Notice, Switch, inputClass } from "@/components/ui/controls";
import { useT } from "@/components/i18n/I18nProvider";
import { CURRENCY_CODES, MIN_CHARGE_MINOR, ZERO_DECIMAL, fromMinorUnits, toMinorUnits } from "@/lib/currencies";

const GRACE = [0, 3, 7, 14];

const decimals = (currency) => (ZERO_DECIMAL.has(currency) ? 0 : 2);

function readPrice(raw) {
  const text = String(raw ?? "").replace(/\s/g, "").replace(",", ".");
  return /^\d+(\.\d{1,2})?$/.test(text) ? Number(text) : NaN;
}

function priceError(t, raw, currency) {
  const price = readPrice(raw);
  if (!String(raw).trim()) return t("Enter a price.");
  if (!Number.isFinite(price)) return t("Use a number like 9.99 or 9,99.");
  if (toMinorUnits(price, currency) < MIN_CHARGE_MINOR) return t("The lowest price is {price} {currency}.", { price: fromMinorUnits(MIN_CHARGE_MINOR, currency).toFixed(decimals(currency)), currency });
  if (decimals(currency) === 0 && !Number.isInteger(price)) return t("Use a whole number for {currency}.", { currency });
  if (price > 100000) return t("The highest price is 100000.");
  return null;
}

const yearlyFrom = (monthly, currency) => {
  const value = readPrice(monthly);
  return Number.isFinite(value) ? (value * 10).toFixed(decimals(currency)) : "";
};

export default function SubscriptionSetup({ guild, roles, rolesSynced, defaultCurrency = "EUR", paymentsReady = true, onClose }) {
  const t = useT();
  const router = useRouter();
  const usable = roles.filter((role) => !role.problem);
  const [roleId, setRoleId] = useState(usable.length === 1 ? usable[0].id : "");
  const [name, setName] = useState(null);
  const [currency, setCurrency] = useState(defaultCurrency);
  const [monthly, setMonthly] = useState(ZERO_DECIMAL.has(defaultCurrency) ? "500" : "4.99");
  const [yearlyOn, setYearlyOn] = useState(true);
  const [yearly, setYearly] = useState(null);
  const [grace, setGrace] = useState(3);
  const [created, setCreated] = useState(null);

  const role = roles.find((item) => item.id === roleId.trim()) ?? null;
  const shownName = name ?? (role ? t("{role} membership", { role: role.name }) : "");
  const shownYearly = yearly ?? yearlyFrom(monthly, currency);

  const roleErrors = {};
  const trimmed = roleId.trim();
  if (!trimmed) roleErrors.role = rolesSynced ? t("Pick the role subscribers get.") : t("Enter the role ID.");
  else if (!ROLE_ID_PATTERN.test(trimmed)) roleErrors.role = t("A role ID is a number with 5 to 25 digits.");
  else if (rolesSynced && !role) roleErrors.role = t("Pick a role from the list.");
  else if (role?.problem) roleErrors.role = t.api(role.problem);

  const priceErrors = {};
  if (!shownName.trim()) priceErrors.name = t("Give the subscription a name.");
  const monthlyProblem = priceError(t, monthly, currency);
  if (monthlyProblem) priceErrors.monthly = monthlyProblem;
  if (yearlyOn) {
    const yearlyProblem = priceError(t, shownYearly, currency);
    if (yearlyProblem) priceErrors.yearly = yearlyProblem;
  }

  const submit = async () => {
    const { data, failed } = await send(`/api/guilds/${encodeURIComponent(guild.id)}/role-subscriptions`, "POST", {
      name: shownName.trim(),
      description: null,
      monthlyPrice: readPrice(monthly),
      yearlyPrice: yearlyOn ? readPrice(shownYearly) : null,
      currency,
      grantRoleId: trimmed,
      graceDays: grace,
      active: true,
    });
    if (failed) return { error: t.api(data.message, "Could not save the subscription. Try again."), step: /role/i.test(String(data.message)) ? "role" : "price" };
    setCreated(data.product);
    router.refresh();
    return null;
  };

  const monthlyValue = readPrice(monthly);
  const yearlyValue = readPrice(shownYearly);
  const previewLines = [
    Number.isFinite(monthlyValue) ? t("{price} a month", { price: t.money(monthlyValue, currency) }) : "",
    yearlyOn && Number.isFinite(yearlyValue) ? t("or {price} a year", { price: t.money(yearlyValue, currency) }) : "",
    role ? t("Role: {role}", { role: role.name }) : "",
  ].filter(Boolean);

  const steps = [
    {
      id: "role",
      label: t("Role"),
      title: t("Which role do subscribers get?"),
      hint: t("The bot adds it when the first payment clears and removes it when the subscription ends."),
      errors: roleErrors,
      content: (show) => (
        <>
          <RolePicker roles={roles} value={roleId} onChange={setRoleId} rolesSynced={rolesSynced} invalid={show && Boolean(roleErrors.role)} />
          {show && roleErrors.role && (
            <p role="alert" className="text-xs font-medium text-red-400">
              {roleErrors.role}
            </p>
          )}
          <p className="text-xs font-medium text-white/45">
            {t("The quickpay bot's role must sit above this role in Server Settings, Roles, or Discord will not let it hand the role out.")}
          </p>
          {!paymentsReady && (
            <Notice tone="warning" title={t("Payments are not ready in this server")}>
              {t("You can set the subscription up now. Members can subscribe once the payout account's Stripe accepts payments.")}
            </Notice>
          )}
        </>
      ),
    },
    {
      id: "price",
      label: t("Price"),
      title: t("How much does it cost?"),
      hint: t("Stripe bills members every month or year on your own account. Current subscribers keep their price if you change it later."),
      errors: priceErrors,
      content: (show) => (
        <>
          <Field label={t("Name")} error={show ? priceErrors.name : null} hint={t("Shown in /buy, on Stripe Checkout and on every invoice.")}>
            {({ id, invalid, describedBy }) => (
              <input
                id={id}
                value={shownName}
                maxLength={80}
                autoComplete="off"
                placeholder={t("VIP membership")}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
                onChange={(event) => setName(event.target.value)}
                className={inputClass}
              />
            )}
          </Field>
          <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
            <Field label={t("Price per month")} error={show ? priceErrors.monthly : null}>
              {({ id, invalid, describedBy }) => (
                <input
                  id={id}
                  value={monthly}
                  inputMode="decimal"
                  autoComplete="off"
                  aria-invalid={invalid || undefined}
                  aria-describedby={describedBy}
                  onChange={(event) => setMonthly(event.target.value)}
                  className={`${inputClass} tabular-nums`}
                />
              )}
            </Field>
            <Field label={t("Currency")}>
              {({ id }) => (
                <select id={id} value={currency} onChange={(event) => setCurrency(event.target.value)} className={`${inputClass} cursor-pointer [&>option]:bg-qp-surface`}>
                  {CURRENCY_CODES.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </div>
          <div className="flex items-center justify-between gap-4 rounded-qp-control border border-qp-line bg-white/[0.03] px-4 py-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white">{t("Yearly price")}</p>
              <p className="mt-0.5 text-xs font-medium text-white/40">{t("Let members pay once a year instead, usually for less.")}</p>
            </div>
            <Switch on={yearlyOn} onChange={setYearlyOn} label={t("Yearly price")} />
          </div>
          {yearlyOn && (
            <Field label={t("Price per year")} error={show ? priceErrors.yearly : null} hint={t("Suggested: ten months for a full year.")}>
              {({ id, invalid, describedBy }) => (
                <input
                  id={id}
                  value={shownYearly}
                  inputMode="decimal"
                  autoComplete="off"
                  aria-invalid={invalid || undefined}
                  aria-describedby={describedBy}
                  onChange={(event) => setYearly(event.target.value)}
                  className={`${inputClass} tabular-nums`}
                />
              )}
            </Field>
          )}
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 text-sm font-semibold text-white">{t("Grace period in days")}</legend>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t("Grace period in days")}>
              {GRACE.map((days) => (
                <button key={days} type="button" role="radio" aria-checked={grace === days} onClick={() => setGrace(days)} className={chipClass(grace === days)}>
                  {days === 0 ? t("None") : t.n(days, "{count} day", "{count} days")}
                </button>
              ))}
            </div>
            <p className="text-xs font-medium text-white/45">
              {t("When a renewal fails, Stripe retries the card. The member keeps the role this many days, then it is removed until they pay.")}
            </p>
          </fieldset>
        </>
      ),
      preview: (
        <PreviewFrame label={t("PREVIEW")} note={t("Roughly how /buy shows it in Discord.")}>
          <DiscordPreview server={guild.name} title={shownName || t("Your subscription")} lines={previewLines} button={t("Subscribe")} />
        </PreviewFrame>
      ),
    },
  ];

  return (
    <SetupWizard
      title={t("Set up a role subscription")}
      intro={t("Members pay monthly or yearly and keep a role while they pay. Stripe handles renewals, the bot handles the role.")}
      docs={{ href: "/docs#role-subscriptions", label: t("Role subscriptions guide") }}
      steps={steps}
      dirty={Boolean(roleId) || name !== null}
      submitLabel={t("Create subscription")}
      onSubmit={submit}
      onClose={onClose}
      done={() => (
        <div className="flex flex-col gap-5">
          <DoneHeader title={t("{name} is on sale", { name: created.name })}>{t("Members subscribe with /buy and manage or cancel it with /subscriptions.")}</DoneHeader>
          <Section label={t("SHARE")}>
            <CopyRow
              label={t("ANNOUNCEMENT FOR YOUR SERVER")}
              value={
                created.yearlyPrice
                  ? t("{name} is here: {monthly} a month or {yearly} a year. Type /buy to join, and /subscriptions to manage it.", {
                      name: created.name,
                      monthly: t.money(created.monthlyPrice, created.currency),
                      yearly: t.money(created.yearlyPrice, created.currency),
                    })
                  : t("{name} is here: {monthly} a month. Type /buy to join, and /subscriptions to manage it.", {
                      name: created.name,
                      monthly: t.money(created.monthlyPrice, created.currency),
                    })
              }
              copyLabel={t("Copy the announcement")}
              multiline
            />
          </Section>
        </div>
      )}
    />
  );
}
