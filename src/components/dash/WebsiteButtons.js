"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { CURRENCY_CODES, ZERO_DECIMAL } from "@/lib/currencies";
import { BUTTON_NAME_MAX, buttonName, buttonPrice } from "@/lib/button-input";
import { returnAddress } from "@/lib/origin";
import { returnPath } from "@/lib/website-settings";
import Modal from "@/components/ui/Modal";
import { Badge, Button, Field, inputClass as fieldClass } from "@/components/ui/controls";
import { Empty, Panel } from "@/components/dash/ui";
import { buttonClass } from "@/components/ui/styles";
import { usePopup } from "@/components/PopupContext";
import { useToast } from "@/components/ToastContext";
import EmbedPreview from "@/components/dash/EmbedPreview";
import LanguageField from "@/components/dash/LanguageField";
import ProductPageModal from "@/components/dash/ProductPageModal";
import { productPageUrl } from "@/lib/product-pages";
import TipPricing, { PricingSwitch, tipFormErrors, tipFormFrom, tipPayload } from "@/components/dash/TipPricing";
import { tipAmountText } from "@/lib/tip-input";
import { useT } from "@/components/i18n/I18nProvider";
import { useSetup } from "@/components/dash/setup/useSetup";
import { ProductRowChart, ProductRowMenu, ProductRowMeta, ProductRowSelect, ProductRowSwitch, ProductToolbar, useProductList, useProductStats } from "@/components/dash/ProductManager";
import { RecurringFields, recurringFormErrors, recurringFormFrom, recurringPayload } from "@/components/dash/RecurringPricing";

export function buttonFormErrors({ name, price, currency, redirectUrl, siteOrigin, pricing = "fixed", tip = null, recurring = null }) {
  const tipErrors = pricing === "tip" && tip ? tipFormErrors(tip, currency) : {};
  return {
    name: buttonName(name).error ?? null,
    price: pricing === "tip" ? null : buttonPrice(price, currency).error ?? null,
    redirectUrl: siteOrigin ? returnAddress(redirectUrl, siteOrigin).error ?? null : null,
    tip: Object.keys(tipErrors).length ? tipErrors : null,
    recurring: pricing === "tip" ? null : recurringFormErrors(recurring),
  };
}

// Pay what you want and a subscription exclude each other, so a tip product is always one-time.
const buttonBody = ({ name, price, currency, pricing, tip, recurring }) =>
  pricing === "tip"
    ? { name, currency, tip: tipPayload(tip), interval: null }
    : { name, price, currency, tip: null, ...recurringPayload(recurring) };

const hasErrors = (errors) => Boolean(errors.name || errors.price || errors.redirectUrl || errors.tip || errors.recurring);

function PriceLabel({ button }) {
  const t = useT();
  if (!button.recurring) return <span className="font-semibold tabular-nums text-qp-text">{t.money(button.price, button.currency)}</span>;
  return (
    <span className="flex flex-col items-start gap-1 sm:items-end sm:text-right">
      <Badge tone="accent">{button.recurring.interval === "year" ? t("Yearly subscription") : t("Monthly subscription")}</Badge>
      <span className="text-qp-hint font-semibold tabular-nums text-qp-text-2">
        {t.money(button.price, button.currency)} / {button.recurring.interval === "year" ? t("year") : t("month")}
        {button.recurring.trialDays > 0 ? `, ${t.n(button.recurring.trialDays, "{count} day trial", "{count} days trial")}` : ""}
      </span>
    </span>
  );
}

const priceText = (price, currency) => Number(price).toFixed(ZERO_DECIMAL.has(currency) ? 0 : 2);

function tipRange(t, tip, currency) {
  const digits = ZERO_DECIMAL.has(currency) ? 0 : 2;
  const amount = (value) => (t.lang === "en" ? tipAmountText(value, currency) : t.number(value, { minimumFractionDigits: digits, maximumFractionDigits: digits }));
  return t("{min} to {max} {currency}", { min: amount(tip.min), max: amount(tip.max), currency });
}

function ReturnPageField({ value, onChange, error, siteOrigin, websiteReturn }) {
  const t = useT();
  return (
    <Field
      label={t("Fallback return page")}
      optional
      error={t.api(error) || null}
      hint={t("Used instead of the website's fallback ({fallback}) when a checkout for this button arrives without a return address. The snippet always sends the page it sits on.", { fallback: websiteReturn || siteOrigin })}
    >
      {({ id, invalid, describedBy }) => (
        <input
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={`${siteOrigin}/thanks`}
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          maxLength={500}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          className={fieldClass}
        />
      )}
    </Field>
  );
}

function EditButtonModal({ button, siteOrigin, siteLocale, websiteReturn, onClose, linkOnly = false }) {
  const t = useT();
  const router = useRouter();
  const { toast } = useToast();
  const [name, setName] = useState(button.name);
  const [price, setPrice] = useState(priceText(button.price, button.currency));
  const [currency, setCurrency] = useState(button.currency);
  const [redirectUrl, setRedirectUrl] = useState(button.redirectUrl ?? "");
  const [pricing, setPricing] = useState(button.tip ? "tip" : "fixed");
  const [tip, setTip] = useState(() => tipFormFrom(button.tip, button.currency));
  const [recurring, setRecurring] = useState(() => recurringFormFrom(button.recurring));
  const [locale, setLocale] = useState(button.locale ?? null);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const errors = buttonFormErrors({ name, price, currency, redirectUrl, siteOrigin, pricing, tip, recurring });
  const invalid = hasErrors(errors);

  const save = async () => {
    setTouched(true);
    if (invalid || busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/buttons/${encodeURIComponent(button.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...buttonBody({ name, price, currency, pricing, tip, recurring }), redirectUrl: redirectUrl.trim(), locale }),
      });
      const data = await response.json().catch(() => ({ error: true }));
      if (data.error) {
        setError(t.api(data.message, "Could not save the button. Try again."));
      } else {
        toast(
          t("Button updated"),
          data.button.tip
            ? t("{name} takes {range}.", { name: data.button.name, range: tipRange(t, data.button.tip, data.button.currency) })
            : t("{name} now costs {price}.", { name: data.button.name, price: t.money(data.button.price, data.button.currency) }),
          { type: "success" }
        );
        onClose();
        router.refresh();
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
      size={pricing === "tip" ? "md" : "sm"}
      title={linkOnly ? t("Edit product") : t("Edit button")}
      description={
        linkOnly
          ? t("The page link stays the same. Buyers see the new name and price the next time the page loads, and checkouts still open at the old price are closed.")
          : t("The embed snippet stays the same. Buyers see the new name and price the next time the page loads, and checkouts still open at the old price are closed.")
      }
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t("Cancel")}
          </Button>
          <Button variant="primary" onClick={save} busy={busy} disabled={touched && invalid}>
            {t("Save changes")}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <Field label={t("Name")} error={touched ? t.api(errors.name) || null : null} counter={`${name.length}/${BUTTON_NAME_MAX}`}>
          {({ id, invalid: bad, describedBy }) => (
            <input
              id={id}
              value={name}
              maxLength={BUTTON_NAME_MAX}
              aria-invalid={bad || undefined}
              aria-describedby={describedBy}
              onChange={(event) => setName(event.target.value)}
              className={fieldClass}
            />
          )}
        </Field>
        <PricingSwitch value={pricing} onChange={setPricing} />
        <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
          {pricing === "fixed" ? (
            <Field label={t("Price")} error={touched ? t.api(errors.price) || null : null}>
              {({ id, invalid: bad, describedBy }) => (
                <input
                  id={id}
                  value={price}
                  inputMode="decimal"
                  autoComplete="off"
                  aria-invalid={bad || undefined}
                  aria-describedby={describedBy}
                  onChange={(event) => setPrice(event.target.value)}
                  className={`${fieldClass} tabular-nums`}
                />
              )}
            </Field>
          ) : (
            <p className="self-end pb-2.5 text-qp-hint text-qp-text-3">{t("Supporters choose the amount within your range.")}</p>
          )}
          <Field label={t("Currency")}>
            {({ id }) => (
              <select id={id} value={currency} onChange={(event) => setCurrency(event.target.value)} className={fieldClass}>
                {CURRENCY_CODES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
        {pricing === "tip" && <TipPricing idPrefix={`edit-${button.id}`} form={tip} currency={currency} errors={touched ? errors.tip ?? {} : {}} onChange={setTip} />}
        {pricing === "fixed" && (
          <RecurringFields idPrefix={`edit-${button.id}`} form={recurring} errors={touched ? errors.recurring ?? {} : {}} onChange={setRecurring} />
        )}
        {button.recurring && (
          <p className="text-qp-hint text-qp-text-3">{t("Existing subscribers keep the price and billing they signed up with. Changes apply to new subscriptions.")}</p>
        )}
        <LanguageField value={locale} onChange={setLocale} siteLocale={siteLocale} disabled={busy} />
        {!linkOnly && (
          <ReturnPageField
            value={redirectUrl}
            onChange={setRedirectUrl}
            error={touched ? errors.redirectUrl : null}
            siteOrigin={siteOrigin}
            websiteReturn={websiteReturn}
          />
        )}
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

function EmbedSnippet({ websiteId, buttonId, origin }) {
  const t = useT();
  const { toast } = useToast();

  const snippet = `<quickpay-checkout-button
  website-id="${websiteId}"
  checkout-button-id="${buttonId}"
></quickpay-checkout-button>
<script src="${origin}/quickpay.v1.js"></script>`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(snippet);
      toast(t("Copied"), t("Embed snippet copied to your clipboard."), { type: "success" });
    } catch {
      toast(t("Could not copy"), t("Select the snippet and copy it by hand."), { type: "error" });
    }
  };

  return (
    <div className="qp-menu-in mt-4 min-w-0 rounded-qp-control bg-black/40 p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-qp-text">{t("Embed snippet")}</p>
        <button type="button" onClick={copy} className={`shrink-0 ${buttonClass("secondary", "sm")}`}>
          {t("Copy")}
        </button>
      </div>
      <pre className="mt-3 min-w-0 whitespace-pre-wrap break-words font-mono text-qp-hint leading-relaxed text-qp-text-2">
        <code>{snippet}</code>
      </pre>
      <EmbedPreview websiteId={websiteId} buttonId={buttonId} />
    </div>
  );
}

export default function WebsiteButtons({ websiteId, buttons, origin, siteOrigin, siteLocale = "en", websiteReturn = null, defaultCurrency = "PLN", linkOnly = false, features = null }) {
  const t = useT();
  const router = useRouter();
  const { confirm } = usePopup();
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState(defaultCurrency);
  const [redirectUrl, setRedirectUrl] = useState("");
  const [showReturn, setShowReturn] = useState(false);
  const [pricing, setPricing] = useState("fixed");
  const [tip, setTip] = useState(() => tipFormFrom(null, defaultCurrency));
  const [recurring, setRecurring] = useState(() => recurringFormFrom(null));
  const [locale, setLocale] = useState(null);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(null);
  const [editing, setEditing] = useState(null);
  const [paging, setPaging] = useState(null);
  const [adding, setAdding] = useState(false);
  const addToggle = useRef(null);
  const guided = useSetup(linkOnly ? "page" : "embed");
  const stats = useProductStats(websiteId, buttons.map((button) => `${button.id}:${button.active !== false}`).join(","));
  const list = useProductList(buttons);

  const errors = buttonFormErrors({ name, price, currency, redirectUrl, siteOrigin, pricing, tip, recurring });

  const create = async (event) => {
    event.preventDefault();
    if (busy) return;
    setTouched(true);
    if (hasErrors(errors)) {
      if (errors.redirectUrl) setShowReturn(true);
      return;
    }

    setBusy(true);
    setError(null);

    try {
      const response = await fetch(`/api/websites/${encodeURIComponent(websiteId)}/buttons`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...buttonBody({ name, price, currency, pricing, tip, recurring }), ...(redirectUrl.trim() ? { redirectUrl: redirectUrl.trim() } : {}), locale }),
      });
      const data = await response.json().catch(() => ({ error: true }));

      if (data.error) {
        setError(t.api(data.message, "Could not create the button. Try again."));
      } else {
        setName("");
        setPrice("");
        setRedirectUrl("");
        setPricing("fixed");
        setTip(tipFormFrom(null, currency));
        setRecurring(recurringFormFrom(null));
        setLocale(null);
        setShowReturn(false);
        setTouched(false);
        // The form gives way to the list, and the focus goes where the next product starts.
        if (adding) addToggle.current?.focus();
        setAdding(false);
        setExpanded(linkOnly ? null : data.button?.id ?? null);
        if (linkOnly && data.button) setPaging({ ...data.button, pageEnabled: false, pageSlug: null, description: null, imageUrl: null });
        toast(t("Button added"), t("{name} is ready to embed.", { name: data.button?.name ?? name }), { type: "success" });
        router.refresh();
      }
    } catch {
      setError(t("Could not create the button. Check your connection and try again."));
    }

    setBusy(false);
  };

  const remove = (button) =>
    confirm({
      title: t("Delete this button?"),
      description: t("{name} and its embed snippet stop working wherever they are placed, and checkouts still open for it are closed. Sales stay in your history. This cannot be undone.", {
        name: <b>{button.name}</b>,
      }),
      confirmText: t("Delete button"),
      cancelText: t("Keep it"),
      destructive: true,
      onConfirm: async () => {
        let data;
        try {
          const res = await fetch(`/api/buttons/${encodeURIComponent(button.id)}`, { method: "DELETE" });
          data = await res.json().catch(() => ({ error: true }));
        } catch {
          throw new Error(t("Could not reach quickpay. Check your connection and try again."));
        }
        if (data.error) throw new Error(t.api(data.message, "Could not delete the button. Try again in a moment."));
        if (expanded === button.id) setExpanded(null);
        toast(t("Button deleted"), t("{name} can no longer be embedded.", { name: button.name }));
        router.refresh();
      },
    });

  const empty = buttons.length === 0;
  // The list comes first. The form opens on demand, and by itself only while there is nothing to list.
  const showForm = adding || empty;

  return (
    <Panel
      id="website-buttons"
      title={t("What you sell here")}
      description={
        linkOnly
          ? t("Each product has its own page. Share its link or QR code anywhere.")
          : t("Paste a button's snippet into your site, or publish it as a product page with its own link.")
      }
      actions={
        <>
          <Button variant="secondary" onClick={guided.start}>
            {linkOnly ? t("Create a product page") : t("Guided embed setup")}
          </Button>
          {!empty && (
            <Button ref={addToggle} variant={adding ? "secondary" : "primary"} aria-expanded={adding} aria-controls="new-product" onClick={() => setAdding(!adding)}>
              {adding ? t("Cancel") : t("New product")}
            </Button>
          )}
        </>
      }
    >
      {showForm && (
        <form id="new-product" onSubmit={create} noValidate className="qp-dash-enter mt-5 flex flex-col gap-4 border-b border-white/[0.06] pb-6">
          <div className="max-w-sm">
            <PricingSwitch value={pricing} onChange={setPricing} />
          </div>
          <div className={`grid gap-3 ${pricing === "fixed" ? "grid-cols-[minmax(0,1fr)_7rem] sm:grid-cols-[minmax(0,1fr)_8rem_7rem]" : "grid-cols-[minmax(0,1fr)_7rem]"}`}>
            <Field className={pricing === "fixed" ? "col-span-2 sm:col-span-1" : ""} label={t("Item")} error={touched ? t.api(errors.name) || null : null}>
              {({ id, invalid, describedBy }) => (
                <input
                  id={id}
                  maxLength={BUTTON_NAME_MAX}
                  aria-invalid={invalid || undefined}
                  aria-describedby={describedBy}
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);
                    setError(null);
                  }}
                  placeholder={pricing === "tip" ? t("Support the stream") : t("What are you selling?")}
                  autoComplete="off"
                  autoFocus={adding}
                  className={fieldClass}
                />
              )}
            </Field>
            {pricing === "fixed" && (
            <Field label={t("Price")} error={touched ? t.api(errors.price) || null : null}>
              {({ id, invalid, describedBy }) => (
                <input
                  id={id}
                  value={price}
                  onChange={(event) => {
                    setPrice(event.target.value);
                    setError(null);
                  }}
                  placeholder={ZERO_DECIMAL.has(currency) ? "1000" : "9.99"}
                  inputMode="decimal"
                  autoComplete="off"
                  aria-invalid={invalid || undefined}
                  aria-describedby={describedBy}
                  className={`${fieldClass} tabular-nums`}
                />
              )}
            </Field>
            )}
            <Field label={t("Currency")}>
              {({ id }) => (
                <select
                  id={id}
                  value={currency}
                  onChange={(event) => {
                    if (pricing === "tip" && ZERO_DECIMAL.has(event.target.value) !== ZERO_DECIMAL.has(currency)) setTip(tipFormFrom(null, event.target.value));
                    setCurrency(event.target.value);
                  }}
                  className={fieldClass}
                >
                  {CURRENCY_CODES.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </div>

          {pricing === "tip" && <TipPricing idPrefix="new-button" form={tip} currency={currency} errors={touched ? errors.tip ?? {} : {}} onChange={setTip} />}
          {pricing === "fixed" && <RecurringFields idPrefix="new-button" form={recurring} errors={touched ? errors.recurring ?? {} : {}} onChange={setRecurring} />}
          <LanguageField className="max-w-sm" value={locale} onChange={setLocale} siteLocale={siteLocale} />

          {showReturn && !linkOnly ? (
            <div className="qp-dash-enter">
              <ReturnPageField
                value={redirectUrl}
                onChange={setRedirectUrl}
                error={touched ? errors.redirectUrl : null}
                siteOrigin={siteOrigin}
                websiteReturn={websiteReturn}
              />
            </div>
          ) : null}

          {error && (
            <p role="alert" className="rounded-qp-control border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-300">
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            {!showReturn && !linkOnly ? (
              <Button variant="ghost" size="sm" onClick={() => setShowReturn(true)} aria-expanded="false">
                {t("Set a fallback return page")}
              </Button>
            ) : (
              <span />
            )}
            <Button type="submit" variant="primary" busy={busy}>
              {busy ? t("Adding") : linkOnly ? (pricing === "tip" ? t("Add tip product") : t("Add product")) : pricing === "tip" ? t("Add tip button") : t("Add button")}
            </Button>
          </div>
        </form>
      )}

      <div className="mt-6 min-w-0">
        {empty ? (
          <Empty title={linkOnly ? t("No products yet") : t("No buttons yet")}>
            {linkOnly
              ? t("Name what you sell and set a price above. You then publish it as a page with its own link and QR code.")
              : t("Name what you sell and set a price above. You get a snippet to paste into your page, and can publish it as a product page too.")}
          </Empty>
        ) : (
          <>
          <ProductToolbar websiteId={websiteId} list={list} features={features} total={buttons.length} />
          <ul className="min-w-0 divide-y divide-white/[0.06]">
            {list.visible.map((button) => {
              const open = expanded === button.id;
              const path = returnPath(button.redirectUrl, siteOrigin);
              return (
                <li key={button.id} className="min-w-0 py-4 last:pb-0">
                  <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2.5 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:gap-x-4 xl:grid-cols-[auto_minmax(0,1fr)_auto_auto_auto]">
                    <ProductRowSelect button={button} list={list} />
                    <div className="min-w-0">
                      <p className="break-words font-semibold text-qp-text sm:truncate" title={button.name}>
                        {button.name}
                      </p>
                      {(button.pageEnabled && button.pageSlug) || path ? (
                        <p className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-qp-hint text-qp-text-3">
                          {button.pageEnabled && button.pageSlug ? (
                            <a
                              href={productPageUrl(origin, button.pageSlug)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-w-0 items-center gap-1.5 rounded font-mono text-emerald-300/90 outline-none hover:text-emerald-200 focus-visible:ring-2 focus-visible:ring-qp-accent/50 max-md:min-h-10"
                            >
                              <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-300" />
                              <span className="truncate">/p/{button.pageSlug}</span>
                            </a>
                          ) : null}
                          {path && (
                            <span className="min-w-0 truncate" title={button.redirectUrl}>
                              {t("fallback {path}", { path })}
                            </span>
                          )}
                        </p>
                      ) : null}
                      <ProductRowMeta button={button} stats={stats} />
                    </div>
                    <div className="col-span-2 col-start-2 row-start-2 min-w-0 sm:col-span-1 sm:col-start-3 sm:row-start-1">
                      {button.tip ? (
                        <span className="flex flex-col items-start gap-1 sm:items-end sm:text-right">
                          <Badge tone="accent">{t("Pay what you want")}</Badge>
                          <span className="text-qp-hint font-semibold tabular-nums text-qp-text-2">{tipRange(t, button.tip, button.currency)}</span>
                        </span>
                      ) : (
                        <PriceLabel button={button} />
                      )}
                    </div>
                    <div className="col-start-3 row-start-1 flex h-6 items-center sm:col-start-4">
                      <ProductRowSwitch button={button} />
                    </div>
                    <div className="relative col-span-3 flex flex-wrap items-center gap-1.5 sm:col-start-2 sm:w-fit xl:col-span-1 xl:col-start-5 xl:row-start-1 xl:-mt-1">
                      <Button size="sm" onClick={() => setEditing(button)} aria-label={t("Edit {name}", { name: button.name })}>
                        {t("Edit")}
                      </Button>
                      {!linkOnly && (
                        <Button
                          size="sm"
                          variant="secondary"
                          aria-expanded={open}
                          aria-label={open ? t("Hide the embed snippet for {name}", { name: button.name }) : t("Show the embed snippet for {name}", { name: button.name })}
                          onClick={() => setExpanded(open ? null : button.id)}
                        >
                          {open ? t("Hide") : t("Embed")}
                        </Button>
                      )}
                      <Button size="sm" onClick={() => setPaging(button)} aria-label={t("Product page for {name}", { name: button.name })}>
                        {t("Page")}
                      </Button>
                      <ProductRowMenu button={button} features={features} list={list} onDelete={() => remove(button)} />
                    </div>
                  </div>

                  <ProductRowChart websiteId={websiteId} button={button} list={list} stats={stats} />
                  {open && !linkOnly && <EmbedSnippet websiteId={websiteId} buttonId={button.id} origin={origin} />}
                </li>
              );
            })}
          </ul>
          </>
        )}
      </div>

      {!empty && (
        <div className="mt-4 flex flex-wrap items-center gap-2 text-qp-hint text-qp-text-3">
          <Badge>
            {linkOnly ? t.n(buttons.length, "{count} product", "{count} products") : t.n(buttons.length, "{count} button", "{count} buttons")}
          </Badge>
          <span>
            {linkOnly
              ? t("Editing a product keeps its page link. Deleting it takes the page down.")
              : t("Editing a button keeps its snippet and page link. Deleting it breaks every copy of the snippet and takes its page down.")}
          </span>
        </div>
      )}

      {paging && <ProductPageModal key={paging.id} button={buttons.find((item) => item.id === paging.id) ?? paging} base={origin} siteLocale={siteLocale} onClose={() => setPaging(null)} />}

      {editing && (
        <EditButtonModal key={editing.id} button={editing} siteOrigin={siteOrigin} siteLocale={siteLocale} websiteReturn={websiteReturn} linkOnly={linkOnly} onClose={() => setEditing(null)} />
      )}
    </Panel>
  );
}
