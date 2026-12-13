"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CURRENCY_CODES, ZERO_DECIMAL, formatMoney } from "@/lib/currencies";
import { BUTTON_NAME_MAX, buttonName, buttonPrice } from "@/lib/button-input";
import { returnAddress } from "@/lib/origin";
import { returnPath } from "@/lib/website-settings";
import Modal from "@/components/ui/Modal";
import { Badge, Button, Field, inputClass as fieldClass } from "@/components/ui/controls";
import { Empty, Panel } from "@/components/dash/ui";
import { buttonClass, labelClass } from "@/components/ui/styles";
import { usePopup } from "@/components/PopupContext";
import { useToast } from "@/components/ToastContext";
import EmbedPreview from "@/components/dash/EmbedPreview";
import ProductPageModal from "@/components/dash/ProductPageModal";
import { productPageUrl } from "@/lib/product-pages";
import TipPricing, { PricingSwitch, tipFormErrors, tipFormFrom, tipPayload } from "@/components/dash/TipPricing";
import { tipRangeText } from "@/lib/tip-input";

export function buttonFormErrors({ name, price, currency, redirectUrl, siteOrigin, pricing = "fixed", tip = null }) {
  const tipErrors = pricing === "tip" && tip ? tipFormErrors(tip, currency) : {};
  return {
    name: buttonName(name).error ?? null,
    price: pricing === "tip" ? null : buttonPrice(price, currency).error ?? null,
    redirectUrl: siteOrigin ? returnAddress(redirectUrl, siteOrigin).error ?? null : null,
    tip: Object.keys(tipErrors).length ? tipErrors : null,
  };
}

const buttonBody = ({ name, price, currency, pricing, tip }) =>
  pricing === "tip" ? { name, currency, tip: tipPayload(tip) } : { name, price, currency, tip: null };

const priceText = (price, currency) => Number(price).toFixed(ZERO_DECIMAL.has(currency) ? 0 : 2);

function ReturnPageField({ value, onChange, error, siteOrigin, websiteReturn }) {
  return (
    <Field
      label="Fallback return page"
      optional
      error={error}
      hint={`Used instead of the website's fallback (${websiteReturn || siteOrigin}) when a checkout for this button arrives without a return address. The snippet always sends the page it sits on.`}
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

function EditButtonModal({ button, siteOrigin, websiteReturn, onClose, linkOnly = false }) {
  const router = useRouter();
  const { toast } = useToast();
  const [name, setName] = useState(button.name);
  const [price, setPrice] = useState(priceText(button.price, button.currency));
  const [currency, setCurrency] = useState(button.currency);
  const [redirectUrl, setRedirectUrl] = useState(button.redirectUrl ?? "");
  const [pricing, setPricing] = useState(button.tip ? "tip" : "fixed");
  const [tip, setTip] = useState(() => tipFormFrom(button.tip, button.currency));
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const errors = buttonFormErrors({ name, price, currency, redirectUrl, siteOrigin, pricing, tip });
  const invalid = Boolean(errors.name || errors.price || errors.redirectUrl || errors.tip);

  const save = async () => {
    setTouched(true);
    if (invalid || busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/buttons/${encodeURIComponent(button.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...buttonBody({ name, price, currency, pricing, tip }), redirectUrl: redirectUrl.trim() }),
      });
      const data = await response.json().catch(() => ({ error: true }));
      if (data.error) {
        setError(data.message || "Could not save the button. Try again.");
      } else {
        toast(
          "Button updated",
          data.button.tip
            ? `${data.button.name} takes ${tipRangeText(data.button.tip, data.button.currency)}.`
            : `${data.button.name} now costs ${formatMoney(data.button.price, data.button.currency)}.`,
          { type: "success" }
        );
        onClose();
        router.refresh();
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
      size={pricing === "tip" ? "md" : "sm"}
      title={linkOnly ? "Edit product" : "Edit button"}
      description={
        linkOnly
          ? "The page link stays the same. Buyers see the new name and price the next time the page loads, and checkouts still open at the old price are closed."
          : "The embed snippet stays the same. Buyers see the new name and price the next time the page loads, and checkouts still open at the old price are closed."
      }
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save} busy={busy} disabled={touched && invalid}>
            Save changes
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
        <Field label="Name" error={touched ? errors.name : null} counter={`${name.length}/${BUTTON_NAME_MAX}`}>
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
            <Field label="Price" error={touched ? errors.price : null}>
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
            <p className="self-end pb-2.5 text-xs font-medium text-white/45">Supporters choose the amount within your range.</p>
          )}
          <Field label="Currency">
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
          <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-300">
            {error}
          </p>
        )}
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  );
}

function EmbedSnippet({ websiteId, buttonId, origin }) {
  const { toast } = useToast();

  const snippet = `<quickpay-checkout-button
  website-id="${websiteId}"
  checkout-button-id="${buttonId}"
></quickpay-checkout-button>
<script src="${origin}/quickpay.v1.js"></script>`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(snippet);
      toast("Copied", "Embed snippet copied to your clipboard.", { type: "success" });
    } catch {
      toast("Could not copy", "Select the snippet and copy it by hand.", { type: "error" });
    }
  };

  return (
    <div className="qp-menu-in mt-4 min-w-0 rounded-xl border border-white/10 bg-black/40 p-4">
      <div className="flex items-center justify-between gap-3">
        <p className={labelClass}>EMBED</p>
        <button type="button" onClick={copy} className={`shrink-0 ${buttonClass("secondary", "sm")}`}>
          Copy
        </button>
      </div>
      <pre className="mt-3 min-w-0 whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-white/60">
        <code>{snippet}</code>
      </pre>
      <EmbedPreview websiteId={websiteId} buttonId={buttonId} />
    </div>
  );
}

export default function WebsiteButtons({ websiteId, buttons, origin, siteOrigin, websiteReturn = null, defaultCurrency = "PLN", linkOnly = false }) {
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
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(null);
  const [editing, setEditing] = useState(null);
  const [paging, setPaging] = useState(null);

  const errors = buttonFormErrors({ name, price, currency, redirectUrl, siteOrigin, pricing, tip });

  const create = async (event) => {
    event.preventDefault();
    if (busy) return;
    setTouched(true);
    if (errors.name || errors.price || errors.redirectUrl || errors.tip) {
      if (errors.redirectUrl) setShowReturn(true);
      return;
    }

    setBusy(true);
    setError(null);

    try {
      const response = await fetch(`/api/websites/${encodeURIComponent(websiteId)}/buttons`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...buttonBody({ name, price, currency, pricing, tip }), ...(redirectUrl.trim() ? { redirectUrl: redirectUrl.trim() } : {}) }),
      });
      const data = await response.json().catch(() => ({ error: true }));

      if (data.error) {
        setError(data.message || "Could not create the button. Try again.");
      } else {
        setName("");
        setPrice("");
        setRedirectUrl("");
        setPricing("fixed");
        setTip(tipFormFrom(null, currency));
        setShowReturn(false);
        setTouched(false);
        setExpanded(linkOnly ? null : data.button?.id ?? null);
        if (linkOnly && data.button) setPaging({ ...data.button, pageEnabled: false, pageSlug: null, description: null, imageUrl: null });
        toast("Button added", `${data.button?.name ?? name} is ready to embed.`, { type: "success" });
        router.refresh();
      }
    } catch {
      setError("Could not create the button. Check your connection and try again.");
    }

    setBusy(false);
  };

  const remove = (button) =>
    confirm({
      title: "Delete this button?",
      description: (
        <>
          <b>{button.name}</b> and its embed snippet stop working wherever they are placed, and checkouts still open for it
          are closed. Sales stay in your history. This cannot be undone.
        </>
      ),
      confirmText: "Delete button",
      cancelText: "Keep it",
      destructive: true,
      onConfirm: async () => {
        let data;
        try {
          const res = await fetch(`/api/buttons/${encodeURIComponent(button.id)}`, { method: "DELETE" });
          data = await res.json().catch(() => ({ error: true }));
        } catch {
          throw new Error("Could not reach quickpay. Check your connection and try again.");
        }
        if (data.error) throw new Error(data.message || "Could not delete the button. Try again in a moment.");
        if (expanded === button.id) setExpanded(null);
        toast("Button deleted", `${button.name} can no longer be embedded.`);
        router.refresh();
      },
    });

  return (
    <Panel
      id="website-buttons"
      label="CHECKOUT BUTTONS"
      title="What you sell here"
      description={
        linkOnly
          ? "Each product is one item at a fixed price, or pay what you want, sold on its own page. Share the link or the QR code anywhere."
          : "Each button is one item at a fixed price, or a tip jar where supporters pay what they want. Paste its snippet wherever it should appear on your site, or publish it as a product page with its own link."
      }
    >
      <form onSubmit={create} noValidate className="mt-6 flex flex-col gap-4 rounded-xl border border-white/10 bg-white/[0.02] p-4 sm:p-5">
        <div className="max-w-sm">
          <PricingSwitch value={pricing} onChange={setPricing} />
        </div>
        <div className={`grid gap-3 ${pricing === "fixed" ? "grid-cols-[minmax(0,1fr)_7rem] sm:grid-cols-[minmax(0,1fr)_8rem_7rem]" : "grid-cols-[minmax(0,1fr)_7rem]"}`}>
          <Field className={pricing === "fixed" ? "col-span-2 sm:col-span-1" : ""} label="Item" error={touched ? errors.name : null}>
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
                placeholder={pricing === "tip" ? "Support the stream" : "What are you selling?"}
                autoComplete="off"
                className={fieldClass}
              />
            )}
          </Field>
          {pricing === "fixed" && (
          <Field label="Price" error={touched ? errors.price : null}>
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
          <Field label="Currency">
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
          <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-300">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          {!showReturn && !linkOnly ? (
            <Button variant="ghost" size="sm" onClick={() => setShowReturn(true)} aria-expanded="false">
              Set a fallback return page
            </Button>
          ) : (
            <span />
          )}
          <Button type="submit" variant="primary" busy={busy}>
            {busy ? "Adding" : linkOnly ? (pricing === "tip" ? "Add tip product" : "Add product") : pricing === "tip" ? "Add tip button" : "Add button"}
          </Button>
        </div>
      </form>

      <div className="mt-6 min-w-0">
        {buttons.length === 0 ? (
          <Empty title={linkOnly ? "No products yet" : "No buttons yet"}>
            {linkOnly
              ? "Name what you sell and set a price above. You then publish it as a page with its own link and QR code."
              : "Name what you sell and set a price above. You get a snippet to paste into your page, and can publish it as a product page too."}
          </Empty>
        ) : (
          <ul className="grid grid-cols-1 min-w-0 gap-2">
            {buttons.map((button) => {
              const open = expanded === button.id;
              const path = returnPath(button.redirectUrl, siteOrigin);
              return (
                <li key={button.id} className={`min-w-0 rounded-xl border bg-white/[0.03] p-4 transition-colors duration-200 ${open ? "border-[#b66dff]/30" : "border-white/10"}`}>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                    <div className="min-w-0 flex-1 basis-48">
                      <p className="truncate font-bold text-white" title={button.name}>
                        {button.name}
                      </p>
                      <p className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-white/40">
                        {button.pageEnabled && button.pageSlug ? (
                          <a
                            href={productPageUrl(origin, button.pageSlug)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-w-0 items-center gap-1.5 rounded font-mono text-emerald-300/90 outline-none hover:text-emerald-200 focus-visible:ring-2 focus-visible:ring-[#b66dff]/50"
                          >
                            <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-300" />
                            <span className="truncate">/p/{button.pageSlug}</span>
                          </a>
                        ) : null}
                        <span className="truncate font-mono">{button.id}</span>
                        {path && (
                          <span className="min-w-0 truncate" title={button.redirectUrl}>
                            <span aria-hidden="true">· </span>fallback {path}
                          </span>
                        )}
                      </p>
                    </div>
                    {button.tip ? (
                      <span className="flex flex-col items-end gap-1 text-right">
                        <Badge tone="accent">Pay what you want</Badge>
                        <span className="text-xs font-bold tabular-nums text-white/70">{tipRangeText(button.tip, button.currency)}</span>
                      </span>
                    ) : (
                      <span className="font-bold tabular-nums text-white">{formatMoney(button.price, button.currency)}</span>
                    )}
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      {!linkOnly && (
                        <Button
                          size="sm"
                          variant={open ? "primary" : "secondary"}
                          aria-expanded={open}
                          aria-label={`${open ? "Hide" : "Show"} the embed snippet for ${button.name}`}
                          onClick={() => setExpanded(open ? null : button.id)}
                        >
                          {open ? "Hide" : "Embed"}
                        </Button>
                      )}
                      <Button size="sm" onClick={() => setPaging(button)} aria-label={`Product page for ${button.name}`}>
                        Page
                      </Button>
                      <Button size="sm" onClick={() => setEditing(button)} aria-label={`Edit ${button.name}`}>
                        Edit
                      </Button>
                      <Button size="sm" variant="dangerGhost" onClick={() => remove(button)} aria-label={`Delete ${button.name}`}>
                        Delete
                      </Button>
                    </div>
                  </div>

                  {open && !linkOnly && <EmbedSnippet websiteId={websiteId} buttonId={button.id} origin={origin} />}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {buttons.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs font-medium text-white/40">
          <Badge>
            {buttons.length} {linkOnly ? "product" : "button"}
            {buttons.length === 1 ? "" : "s"}
          </Badge>
          <span>
            {linkOnly
              ? "Editing a product keeps its page link. Deleting it takes the page down."
              : "Editing a button keeps its snippet and page link. Deleting it breaks every copy of the snippet and takes its page down."}
          </span>
        </div>
      )}

      {paging && <ProductPageModal key={paging.id} button={buttons.find((item) => item.id === paging.id) ?? paging} base={origin} onClose={() => setPaging(null)} />}

      {editing && (
        <EditButtonModal key={editing.id} button={editing} siteOrigin={siteOrigin} websiteReturn={websiteReturn} linkOnly={linkOnly} onClose={() => setEditing(null)} />
      )}
    </Panel>
  );
}
