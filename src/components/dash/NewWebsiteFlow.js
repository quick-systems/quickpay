"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { legalFetch } from "@/lib/legal-client";
import { CURRENCY_CODES, ZERO_DECIMAL } from "@/lib/currencies";
import { msg } from "@/lib/i18n";
import { useT } from "@/components/i18n/I18nProvider";
import { BUTTON_NAME_MAX } from "@/lib/button-input";
import { normaliseOrigin } from "@/lib/origin";
import { WEBSITE_NAME_MAX, websiteLabel, websiteName } from "@/lib/website-name";
import { NEW_WEBSITE_STEPS, firstInvalidStep, newWebsiteErrors, newWebsitePayload, stepForApiError } from "@/lib/onboarding";
import { Badge, Button, Field, inputClass } from "@/components/ui/controls";
import { buttonClass, choiceClass, labelClass, panelClass } from "@/components/ui/styles";
import { BackLink, CheckIcon, PageHeader, StepProgress, SuccessMark } from "@/components/dash/ui";
import PlanLimitNote, { isPlanRefusal } from "@/components/dash/PlanLimitNote";

const STRIPE = {
  ready: { tone: "success", label: msg("Stripe ready"), text: msg("Buyers can pay as soon as the snippet is on your page.") },
  incomplete: { tone: "warning", label: msg("Stripe unfinished"), text: msg("Finish the Stripe setup and the buttons start taking payments.") },
  disconnected: {
    tone: "warning",
    label: msg("Stripe not connected"),
    text: msg("Connect Stripe so the buttons can take payments. You can do it right after this."),
    after: msg("Connect Stripe so the buttons can take payments."),
  },
};

const ARROW = (
  <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M3 8h10m0 0-4-4m4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

function priceLabel(price, currency, t) {
  const amount = Number(String(price ?? "").replace(/\s/g, "").replace(",", "."));
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return t.money(amount, currency);
}

function Journey({ step, origin, buttonLabel, stripe, linkOnly }) {
  const t = useT();
  const items = [
    {
      key: "click",
      title: linkOnly ? t("A buyer opens your product page") : t("A buyer clicks your button"),
      detail: buttonLabel ?? (linkOnly ? t("Your product, with its own link and QR code") : t("Your checkout button")),
      where: linkOnly ? t("on a link you share anywhere") : origin ? t("on {place}", { place: origin }) : t("on your website"),
      plain: linkOnly,
      live: step === "address" || step === "button",
    },
    {
      key: "pay",
      title: t("They pay in a Stripe checkout"),
      detail: t("The money goes to your own Stripe account"),
      plain: true,
      where: null,
      live: false,
      badge: STRIPE[stripe],
    },
    {
      key: "back",
      title: linkOnly ? t("They see a thank you on the page") : t("They come back to your page"),
      detail: linkOnly ? t("Stripe emails the receipt") : `${origin ?? "https://your.site"}/...?quickpay=paid`,
      plain: linkOnly,
      where: null,
      live: false,
    },
  ];

  return (
    <aside className="qp-rise lg:sticky lg:top-8 lg:self-start" style={{ "--i": 1 }} aria-label={t("How a sale works")}>
      <p className={labelClass}>{t("HOW A SALE WORKS")}</p>
      <ol className={`${panelClass} mt-3 flex flex-col p-5`}>
        {items.map((item, index) => {
          const all = step === "review";
          const lit = all || item.live;
          return (
            <li key={item.key} className="relative flex gap-3.5 pb-6 last:pb-0">
              {index < items.length - 1 && <span aria-hidden="true" className="absolute left-[11px] top-7 h-[calc(100%-1.75rem)] w-px bg-white/10" />}
              <span
                aria-hidden="true"
                className={`relative mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border font-mono text-[10px] font-semibold transition-colors duration-300 ${
                  lit ? "border-qp-accent/60 bg-qp-accent-strong/30 text-white" : "border-white/15 text-white/45"
                }`}
              >
                {index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className={`text-sm font-semibold transition-colors duration-300 ${lit ? "text-white" : "text-white/70"}`}>{item.title}</p>
                <p className={`mt-1 text-white/45 ${item.plain ? "text-xs font-medium" : "break-all font-mono text-[11px] leading-relaxed"}`}>{item.detail}</p>
                {item.where && <p className="mt-0.5 break-all font-mono text-[11px] text-qp-accent-text/80">{item.where}</p>}
                {item.badge && (
                  <Badge tone={item.badge.tone} dot className="mt-2">
                    {t(item.badge.label)}
                  </Badge>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-xs font-medium text-white/40">
        {linkOnly ? t("Nothing goes live until you publish a product page.") : t("Nothing goes live until you paste the snippet into your page.")}
      </p>
    </aside>
  );
}

function Done({ result, stripe }) {
  const t = useT();
  const checks = [
    {
      label: result.linkOnly ? t("Shop added") : t("Website added"),
      text: result.linkOnly ? t("{name}, product pages only", { name: result.name }) : result.name ? `${result.name}, ${result.domain}` : result.domain,
      done: true,
    },
    {
      label: result.button ? t("First button ready") : t("No button yet"),
      text: result.button ? `${result.button.name}, ${t.money(result.button.price, result.button.currency)}` : result.buttonError ?? t("Add one on the website page."),
      done: Boolean(result.button),
    },
    { label: t(STRIPE[stripe].label), text: t(STRIPE[stripe].after ?? STRIPE[stripe].text), done: stripe === "ready" },
  ];

  return (
    <div className={`${panelClass} qp-rise flex w-full flex-col items-center p-6 text-center sm:p-10`}>
      <SuccessMark className="h-16 w-16" />
      <h1 className="mt-6 text-2xl font-semibold text-white">
        {t("{name} is set up", { name: <span className="break-all">{websiteLabel(result, t)}</span> })}
      </h1>
      <p className="mt-2 max-w-sm text-sm font-medium text-white/50">
        {result.linkOnly
          ? result.button
            ? t("Publish your product page, then share its link or QR code.")
            : t("Add a product, then publish its page and share the link.")
          : result.button
            ? t("Copy the snippet for your button and paste it where it should appear.")
            : t("Create a checkout button, then paste its snippet into your page.")}
      </p>

      <ul className="mt-8 flex w-full flex-col gap-2 text-left">
        {checks.map((check, index) => (
          <li
            key={check.label}
            style={{ "--i": index + 2 }}
            className="qp-rise flex items-start gap-3 rounded-qp-control border border-qp-line bg-white/[0.03] px-4 py-3"
          >
            <span
              aria-hidden="true"
              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                check.done ? "bg-emerald-400/15 text-emerald-300" : "border border-amber-300/40 text-amber-300"
              }`}
            >
              {check.done ? <CheckIcon /> : <span className="h-1.5 w-1.5 rounded-full bg-amber-300" />}
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-white">
                {check.label}
                <span className="sr-only">{check.done ? ` ${t("(done)")}` : ` ${t("(to do)")}`}</span>
              </span>
              <span className="mt-0.5 block break-words text-xs font-medium text-white/45">{check.text}</span>
            </span>
          </li>
        ))}
      </ul>

      <div className="mt-8 flex w-full flex-col gap-2 sm:flex-row sm:justify-center">
        <Link href={`/dash/websites/${encodeURIComponent(result.id)}`} className={buttonClass("primary", "lg")}>
          {result.linkOnly ? (result.button ? t("Publish the page") : t("Add a product")) : result.button ? t("Get the snippet") : t("Add a button")}
          {ARROW}
        </Link>
        {stripe !== "ready" && (
          <Link href="/dash/payouts" className={buttonClass("secondary", "lg")}>
            {stripe === "incomplete" ? t("Finish Stripe setup") : t("Connect Stripe")}
          </Link>
        )}
      </div>
    </div>
  );
}

export default function NewWebsiteFlow({ stripe = "disconnected", first = false }) {
  const t = useT();
  const headingRef = useRef(null);
  const domainRef = useRef(null);
  const nameRef = useRef(null);
  const siteNameRef = useRef(null);

  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState(1);
  const [draft, setDraft] = useState({
    linkOnly: false,
    domain: "",
    name: "",
    skipButton: false,
    buttonName: "",
    price: "",
    currency: "PLN",
  });
  const [shown, setShown] = useState({});
  const [formError, setFormError] = useState(null);
  const [creating, setCreating] = useState(false);
  const [result, setResult] = useState(null);
  const moved = useRef(false);

  const current = NEW_WEBSITE_STEPS[step];
  const errors = newWebsiteErrors(current.id, draft);
  const visible = shown[current.id] ? errors : {};
  const origin = normaliseOrigin(draft.domain);
  const price = draft.skipButton ? null : priceLabel(draft.price, draft.currency, t);
  const buttonLabel = !draft.skipButton && draft.buttonName.trim() ? `${draft.buttonName.trim()}${price ? ` · ${price}` : ""}` : null;
  const dirty = Boolean(draft.domain.trim() || draft.name.trim() || draft.buttonName.trim());
  const siteLabel = websiteName(draft.name).value ?? (draft.linkOnly ? "" : origin ?? draft.domain.trim());

  useEffect(() => {
    if (!dirty || creating || result) return;
    const onBeforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty, creating, result]);

  useEffect(() => {
    if (result) return;
    if (!moved.current) {
      moved.current = true;
      domainRef.current?.focus();
      return;
    }
    const target = { address: domainRef, button: nameRef }[current.id];
    (target?.current ?? (current.id === "address" ? siteNameRef.current : null) ?? headingRef.current)?.focus();
  }, [step, current.id, result]);

  const update = (patch) => {
    setDraft((value) => ({ ...value, ...patch }));
    setFormError(null);
  };

  const go = (index) => {
    setDirection(index >= step ? 1 : -1);
    setStep(index);
    setFormError(null);
  };

  const next = () => {
    if (Object.keys(errors).length > 0) {
      setShown((value) => ({ ...value, [current.id]: true }));
      const target = errors.domain ? domainRef : errors.name ? siteNameRef : nameRef;
      (target.current ?? siteNameRef.current)?.focus();
      return;
    }
    go(Math.min(NEW_WEBSITE_STEPS.length - 1, step + 1));
  };

  const skipButton = () => {
    update({ skipButton: true });
    go(step + 1);
  };

  const create = async () => {
    if (creating) return;
    const broken = firstInvalidStep(draft);
    if (broken !== -1) {
      setShown((value) => ({ ...value, [NEW_WEBSITE_STEPS[broken].id]: true }));
      go(broken);
      return;
    }
    const payload = newWebsitePayload(draft);
    setCreating(true);
    setFormError(null);

    let website;
    try {
      const response = await legalFetch("/api/websites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload.website),
      });
      const data = await response.json().catch(() => ({ error: true }));
      if (data.error || !data.website) {
        const message =
          response.status === 409 && data?.code === "legal_acceptance_required"
            ? t("Accept the seller terms to add a website.")
            : isPlanRefusal(data)
              ? <PlanLimitNote data={data} />
              : t.api(data.message, "Could not add the website. Try again.");
        const target = NEW_WEBSITE_STEPS.findIndex((item) => item.id === stepForApiError(data.message));
        setCreating(false);
        if (target !== step && target !== -1) go(target);
        setFormError(message);
        return;
      }
      website = data.website;
    } catch {
      setCreating(false);
      setFormError(t("Could not reach quickpay. Check your connection and try again."));
      return;
    }

    let button = null;
    let buttonError = null;
    if (payload.button) {
      try {
        const response = await fetch(`/api/websites/${encodeURIComponent(website.id)}/buttons`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload.button),
        });
        const data = await response.json().catch(() => ({ error: true }));
        if (data.error || !data.button) buttonError = t("The button was not created: {reason}", { reason: t.api(data.message, "try again on the website page.") });
        else button = data.button;
      } catch {
        buttonError = t("The button was not created because the connection dropped. Add it on the website page.");
      }
    }

    setResult({ id: website.id, domain: website.domain, name: website.name ?? null, linkOnly: Boolean(website.linkOnly), button, buttonError });
    setCreating(false);
  };

  const onSubmit = (event) => {
    event.preventDefault();
    if (current.id === "review") create();
    else next();
  };

  if (result) {
    return (
      <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
        <BackLink href="/dash/websites" label={t("WEBSITES")} />
        <p className="sr-only" role="status">
          {t("{name} was added.", { name: websiteLabel(result, t) })}
        </p>
        <Done result={result} stripe={stripe} />
      </div>
    );
  }

  const heading = (text) => (
    <h2 ref={headingRef} tabIndex={-1} className="text-xl font-semibold text-white outline-none">
      {text}
    </h2>
  );

  const summary = [
    { term: t("Name"), value: siteLabel, target: 0 },
    { term: t("Address"), value: draft.linkOnly ? t("Product pages only") : origin ?? draft.domain, target: 0 },
    { term: t("First button"), value: draft.skipButton ? t("Skipped, add one later") : buttonLabel, target: 1 },
  ];
  const steps = NEW_WEBSITE_STEPS.map((item) => ({ ...item, label: t(item.label) }));
  const fieldError = (error) => (error ? t.api(error) : error);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8">
      <PageHeader
        back={{ href: "/dash/websites", label: t("WEBSITES") }}
        title={first ? t("Sell on your website or by link") : t("Add a website")}
        description={t("Three short steps. No website? Sell through product pages with their own link and QR code.")}
      />

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <form onSubmit={onSubmit} noValidate className="flex min-w-0 flex-col gap-5">
          <StepProgress steps={steps} current={step} label={t("Website setup steps")} t={t} />

          <div key={current.id} className={`${panelClass} ${direction > 0 ? "qp-step-forward" : "qp-step-back"} p-5 sm:p-8`}>
            {current.id === "address" && (
              <>
                {heading(t("Where do you sell?"))}
                <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label={t("Where you sell")}>
                  {[
                    { value: false, title: t("On my website"), text: t("Embed checkout buttons in your own pages.") },
                    { value: true, title: t("No website yet"), text: t("Product pages on quickpay with a link and QR code.") },
                  ].map((option) => (
                    <button
                      key={option.title}
                      type="button"
                      role="radio"
                      aria-checked={draft.linkOnly === option.value}
                      onClick={() => update({ linkOnly: option.value })}
                      className={`${choiceClass(draft.linkOnly === option.value)} flex-col items-start gap-1 px-4 py-3`}
                    >
                      <span className="text-sm font-semibold">{option.title}</span>
                      <span className="text-xs font-medium text-white/50">{option.text}</span>
                    </button>
                  ))}
                </div>
                {draft.linkOnly ? (
                  <p className="mt-5 text-sm font-medium text-white/50">
                    {t("Every product gets a public page at a quickpay link, with the same Stripe checkout. Share it in Discord, on social media or as a QR code. After paying, buyers stay on the page.")}
                  </p>
                ) : (
                  <p className="mt-5 text-sm font-medium text-white/50">
                    {t("The address of the site the buttons go on. After paying, buyers come back to the page they bought on, and only ever to this address.")}
                  </p>
                )}
                {!draft.linkOnly && (
                <Field
                  className="mt-6"
                  label={t("Website address")}
                  error={fieldError(visible.domain)}
                  hint={
                    origin && origin !== draft.domain.trim().replace(/\/+$/, "")
                      ? t("Saved as {origin}. Paths are dropped, only the origin counts.", { origin })
                      : t("For local testing use something like http://localhost:3000.")
                  }
                >
                  {({ id, invalid, describedBy }) => (
                    <input
                      id={id}
                      ref={domainRef}
                      value={draft.domain}
                      onChange={(event) => update({ domain: event.target.value })}
                      placeholder="https://shop.example.com"
                      autoComplete="url"
                      inputMode="url"
                      spellCheck={false}
                      maxLength={200}
                      aria-invalid={invalid || undefined}
                      aria-describedby={describedBy}
                      className={`${inputClass} py-3 text-base`}
                    />
                  )}
                </Field>
                )}
                <Field
                  className="mt-5"
                  label={draft.linkOnly ? t("Shop name") : t("Name")}
                  optional={!draft.linkOnly}
                  error={fieldError(visible.name)}
                  hint={
                    draft.linkOnly
                      ? t("How the shop shows up in your dashboard and sales.")
                      : t("How the site shows up in your dashboard and sales. Empty uses {fallback}.", { fallback: origin ?? t("the address") })
                  }
                >
                  {({ id, invalid, describedBy }) => (
                    <input
                      id={id}
                      ref={siteNameRef}
                      value={draft.name}
                      onChange={(event) => update({ name: event.target.value })}
                      placeholder={origin ? new URL(origin).host : t("My shop")}
                      autoComplete="off"
                      maxLength={WEBSITE_NAME_MAX}
                      aria-invalid={invalid || undefined}
                      aria-describedby={describedBy}
                      className={inputClass}
                    />
                  )}
                </Field>
              </>
            )}

            {current.id === "button" && (
              <>
                {heading(t("What is the first thing you sell?"))}
                <p className="mt-1.5 text-sm font-medium text-white/50">
                  {draft.linkOnly ? t("One product is one item at one price. You publish its page next.") : t("One button is one item at one price. You get a snippet for it next.")}
                </p>
                <div className="mt-6 grid grid-cols-[minmax(0,1fr)_7rem] gap-4 sm:grid-cols-[minmax(0,1fr)_8rem_7rem]">
                  <Field className="col-span-2 sm:col-span-1" label={t("Item")} error={fieldError(visible.buttonName)} counter={`${draft.buttonName.length}/${BUTTON_NAME_MAX}`}>
                    {({ id, invalid, describedBy }) => (
                      <input
                        id={id}
                        ref={nameRef}
                        value={draft.buttonName}
                        onChange={(event) => update({ buttonName: event.target.value, skipButton: false })}
                        placeholder={t("VIP rank")}
                        maxLength={BUTTON_NAME_MAX}
                        autoComplete="off"
                        aria-invalid={invalid || undefined}
                        aria-describedby={describedBy}
                        className={inputClass}
                      />
                    )}
                  </Field>
                  <Field label={t("Price")} error={fieldError(visible.price)}>
                    {({ id, invalid, describedBy }) => (
                      <input
                        id={id}
                        value={draft.price}
                        onChange={(event) => update({ price: event.target.value, skipButton: false })}
                        placeholder={ZERO_DECIMAL.has(draft.currency) ? "1000" : "9.99"}
                        inputMode="decimal"
                        autoComplete="off"
                        aria-invalid={invalid || undefined}
                        aria-describedby={describedBy}
                        className={`${inputClass} tabular-nums`}
                      />
                    )}
                  </Field>
                  <Field label={t("Currency")}>
                    {({ id }) => (
                      <select id={id} value={draft.currency} onChange={(event) => update({ currency: event.target.value })} className={inputClass}>
                        {CURRENCY_CODES.map((code) => (
                          <option key={code} value={code}>
                            {code}
                          </option>
                        ))}
                      </select>
                    )}
                  </Field>
                </div>
              </>
            )}

            {current.id === "review" && (
              <>
                {heading(t("Ready to add your website?"))}
                <p className="mt-1.5 text-sm font-medium text-white/50">{t("Check the details. Each one can be changed later.")}</p>
                <dl className="mt-6 divide-y divide-white/5 rounded-qp-control border border-qp-line">
                  {summary.map((row) => (
                    <div key={row.term} className="flex items-center justify-between gap-4 px-4 py-3">
                      <dt className="shrink-0 qp-label text-white/45">{row.term.toUpperCase()}</dt>
                      <dd className="flex min-w-0 items-center gap-3">
                        <span className="truncate text-sm font-semibold text-white" title={row.value ?? ""}>
                          {row.value}
                        </span>
                        <button
                          type="button"
                          onClick={() => go(row.target)}
                          className="shrink-0 cursor-pointer rounded-md px-1.5 text-xs font-semibold text-qp-accent-text outline-none transition-colors duration-200 hover:text-white focus-visible:ring-2 focus-visible:ring-qp-accent/60"
                        >
                          {t("Edit")}<span className="sr-only"> {row.term}</span>
                        </button>
                      </dd>
                    </div>
                  ))}
                  <div className="flex items-center justify-between gap-4 px-4 py-3">
                    <dt className="shrink-0 qp-label text-white/45">{t("PAYMENTS")}</dt>
                    <dd>
                      <Badge tone={STRIPE[stripe].tone} dot>
                        {t(STRIPE[stripe].label)}
                      </Badge>
                    </dd>
                  </div>
                </dl>
                <p className="mt-3 text-xs font-medium text-white/45">{t(STRIPE[stripe].text)}</p>
              </>
            )}
          </div>

          {formError && (
            <p role="alert" className="qp-dash-enter rounded-qp-control border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-300">
              {formError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            {step > 0 ? (
              <Button onClick={() => go(step - 1)} disabled={creating}>
                {t("Back")}
              </Button>
            ) : (
              <Link href="/dash/websites" className={buttonClass("ghost")}>
                {t("Cancel")}
              </Link>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {current.id === "button" && (
                <Button variant="ghost" onClick={skipButton}>
                  {t("Skip for now")}
                </Button>
              )}
              <Button type="submit" variant="primary" size="lg" busy={creating}>
                {current.id === "review" ? (creating ? t("Adding your website") : t("Add website")) : t("Continue")}
                {!creating && current.id !== "review" && ARROW}
              </Button>
            </div>
          </div>
        </form>

        <Journey step={current.id} origin={origin} buttonLabel={buttonLabel} stripe={stripe} linkOnly={draft.linkOnly} />
      </div>
    </div>
  );
}
