"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import SetupWizard from "@/components/dash/setup/SetupWizard";
import ProductFields, { blankProduct, productBody, productErrors } from "@/components/dash/setup/ProductFields";
import { ChoiceCards, CopyRow, DoneHeader, PreviewFrame, Section, send } from "@/components/dash/setup/parts";
import { CheckoutPreview } from "@/components/dash/setup/previews";
import { websiteSnippet } from "@/components/dash/setup/TipsSetup";
import EmbedPreview from "@/components/dash/EmbedPreview";
import { Field, Notice, inputClass } from "@/components/ui/controls";
import { buttonClass } from "@/components/ui/styles";
import { useT } from "@/components/i18n/I18nProvider";
import { legalFetch } from "@/lib/legal-client";
import { normaliseOrigin } from "@/lib/origin";
import { WEBSITE_NAME_MAX, websiteFormErrors, websiteName } from "@/lib/website-settings";

const NEW = "new";

export default function EmbedSetup({ places, origin, stripeReady, defaultCurrency = "EUR", websiteId = null, onClose }) {
  const t = useT();
  const router = useRouter();
  const sites = places.websites.filter((site) => !site.linkOnly);
  const [siteId, setSiteId] = useState(websiteId ?? sites[0]?.id ?? NEW);
  const [domain, setDomain] = useState("");
  const [siteName, setSiteName] = useState("");
  const site = sites.find((item) => item.id === siteId);
  const buttons = site?.buttons ?? [];
  const [buttonId, setButtonId] = useState(buttons[0]?.id ?? NEW);
  const [product, setProduct] = useState(() => blankProduct(site?.currency ?? defaultCurrency));
  const [created, setCreated] = useState({});

  const chooseSite = (id) => {
    setSiteId(id);
    const next = sites.find((item) => item.id === id);
    setButtonId(next?.buttons[0]?.id ?? NEW);
    if (next) setProduct((current) => ({ ...blankProduct(next.currency, current.name), pricing: current.pricing, locale: current.locale }));
    setCreated({});
  };

  const siteErrors = {};
  if (siteId === NEW) {
    const checked = websiteFormErrors({ domain, redirectUrl: "", name: siteName });
    if (checked.domain) siteErrors.domain = t.api(checked.domain);
    if (checked.name) siteErrors.name = t.api(checked.name);
  }
  const buttonErrors = buttonId === NEW ? productErrors(t, product) : {};
  const chosen = buttons.find((item) => item.id === buttonId);
  const siteOrigin = siteId === NEW ? normaliseOrigin(domain) : site?.domain;

  const submit = async () => {
    const state = { ...created };
    const keep = (patch) => {
      Object.assign(state, patch);
      setCreated({ ...state });
    };
    if (!state.websiteId) {
      if (siteId === NEW) {
        const body = { domain: websiteFormErrors({ domain, redirectUrl: "" }).origin ?? domain.trim() };
        const name = websiteName(siteName).value;
        if (name) body.name = name;
        const response = await legalFetch("/api/websites", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        const data = await response.json().catch(() => ({ error: true }));
        if (data.error || !data.website) {
          return {
            error:
              response.status === 409 && data?.code === "legal_acceptance_required"
                ? t("Accept the seller terms to add a website.")
                : t.api(data.message, "Could not add the website. Try again."),
            step: "site",
          };
        }
        keep({ websiteId: data.website.id });
      } else keep({ websiteId: siteId });
    }
    if (!state.buttonId) {
      if (buttonId === NEW) {
        const { data, failed } = await send(`/api/websites/${encodeURIComponent(state.websiteId)}/buttons`, "POST", productBody(product));
        if (failed) return { error: t.api(data.message, "Could not create the button. Try again."), step: "button" };
        keep({ buttonId: data.button.id });
      } else keep({ buttonId });
    }
    router.refresh();
    return null;
  };

  const siteOptions = [
    ...sites.map((item) => ({ value: item.id, title: item.label, text: item.label === item.domain ? null : item.domain })),
    { value: NEW, title: t("A new website"), text: t("Add the address of the site the button goes on.") },
  ];
  const buttonOptions = [
    ...buttons.map((item) => ({
      value: item.id,
      title: item.name,
      text: item.tip ? t("Pay what you want") : t.money(item.price, item.currency),
    })),
    { value: NEW, title: t("A new button"), text: t("Name it and set the price.") },
  ];

  const steps = [
    {
      id: "site",
      label: t("Website"),
      title: t("Which website gets the button?"),
      hint: t("After paying, buyers come back to the page they bought on, and only ever to this address."),
      errors: siteErrors,
      content: (show) => (
        <>
          {sites.length > 0 && <ChoiceCards label={t("Website")} value={siteId} options={siteOptions} onChange={chooseSite} columns={2} />}
          {siteId === NEW && (
            <>
              <Field
                label={t("Website address")}
                error={show ? siteErrors.domain : null}
                hint={siteOrigin && siteOrigin !== domain.trim().replace(/\/+$/, "") ? t("Saved as {origin}. Paths are dropped, only the origin counts.", { origin: siteOrigin }) : t("For local testing use something like http://localhost:3000.")}
              >
                {({ id, invalid, describedBy }) => (
                  <input
                    id={id}
                    value={domain}
                    onChange={(event) => setDomain(event.target.value)}
                    placeholder="https://shop.example.com"
                    autoComplete="url"
                    inputMode="url"
                    spellCheck={false}
                    maxLength={200}
                    aria-invalid={invalid || undefined}
                    aria-describedby={describedBy}
                    className={inputClass}
                  />
                )}
              </Field>
              <Field label={t("Name")} optional error={show ? siteErrors.name : null}>
                {({ id, invalid, describedBy }) => (
                  <input
                    id={id}
                    value={siteName}
                    onChange={(event) => setSiteName(event.target.value)}
                    placeholder={siteOrigin ? new URL(siteOrigin).host : t("My shop")}
                    maxLength={WEBSITE_NAME_MAX}
                    autoComplete="off"
                    aria-invalid={invalid || undefined}
                    aria-describedby={describedBy}
                    className={inputClass}
                  />
                )}
              </Field>
            </>
          )}
          {!stripeReady && (
            <Notice tone="warning" title={t("Stripe is not ready yet")}>
              {t("Buttons show as unavailable until Stripe accepts payments for your account.")}
            </Notice>
          )}
        </>
      ),
    },
    {
      id: "button",
      label: t("Button"),
      title: t("What does the button sell?"),
      hint: t("One button is one item at one price. Use it on as many pages as you like."),
      errors: buttonErrors,
      content: (show) => (
        <>
          {buttons.length > 0 && <ChoiceCards label={t("Button")} value={buttonId} options={buttonOptions} onChange={setButtonId} columns={2} />}
          {buttonId === NEW && <ProductFields idPrefix="setup-embed" siteLocale={site?.locale} product={product} onChange={setProduct} errors={show ? buttonErrors : {}} />}
        </>
      ),
      preview: (
        <PreviewFrame label={t("Preview")} note={t("Roughly how the checkout looks. The real one uses your popup design.")}>
          {chosen ? (
            <CheckoutPreview shop={site?.label} name={chosen.name} currency={chosen.currency} price={chosen.price} tip={chosen.tip ? { min: String(chosen.tip.min), max: String(chosen.tip.max), suggested: chosen.tip.suggested.map(String) } : null} />
          ) : (
            <CheckoutPreview
              shop={siteId === NEW ? siteName || siteOrigin : site?.label}
              name={product.name}
              currency={product.currency}
              price={product.pricing === "fixed" ? product.price : null}
              tip={product.pricing === "tip" ? product.tip : null}
            />
          )}
        </PreviewFrame>
      ),
    },
  ];

  const snippet = created.buttonId ? websiteSnippet(origin, created.websiteId, created.buttonId) : "";

  return (
    <SetupWizard
      title={t("Add a checkout button to your website")}
      intro={t("Pick the site and what to sell, then paste one snippet. Buyers pay in a Stripe popup without leaving your page.")}
      docs={{ href: "/docs#checkout-buttons", label: t("Checkout button guide") }}
      steps={steps}
      dirty={Boolean(domain.trim() || product.name.trim())}
      submitLabel={buttonId === NEW || siteId === NEW ? t("Create and get the snippet") : t("Get the snippet")}
      onSubmit={submit}
      onClose={onClose}
      done={() => (
        <div className="flex flex-col gap-5">
          <DoneHeader title={t("Your snippet is ready")}>{t("Paste it where the button should appear. It works on any page of {site}.", { site: siteOrigin ?? "" })}</DoneHeader>
          <Section label={t("Embed snippet")}>
            <CopyRow label={t("Embed snippet")} value={snippet} copyLabel={t("Copy the snippet")} multiline />
            <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm text-qp-text-2 marker:text-qp-accent">
              <li>{t("Plain HTML: paste it into the page where the button goes.")}</li>
              <li>{t("WordPress: add a Custom HTML block and paste it there.")}</li>
              <li>{t("Wix, Squarespace, Webflow and others: use their Embed or Code block.")}</li>
            </ul>
            <EmbedPreview websiteId={created.websiteId} buttonId={created.buttonId} />
          </Section>
          <Section label={t("Next")}>
            <p className="text-sm text-qp-text-2">
              {t("After paying, buyers return to the same page with ?quickpay=paid. For automatic delivery, add a webhook and quickpay signs every sale it sends you.")}
            </p>
            <div className="flex flex-wrap gap-2">
              <Link href={`/dash/websites/${created.websiteId}?tab=webhook`} className={buttonClass("secondary", "sm")}>
                {t("Set up a webhook")}
              </Link>
              <Link href={`/dash/websites/${created.websiteId}/popup`} className={buttonClass("secondary", "sm")}>
                {t("Popup design")}
              </Link>
            </div>
          </Section>
        </div>
      )}
    />
  );
}
