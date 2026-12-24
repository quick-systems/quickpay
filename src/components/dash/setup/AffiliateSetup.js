"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import SetupWizard from "@/components/dash/setup/SetupWizard";
import { CopyRow, DoneHeader, PreviewFrame, Section, chipClass, send } from "@/components/dash/setup/parts";
import { setupHref } from "@/lib/setup-links";
import { Field, Notice, inputClass } from "@/components/ui/controls";
import { buttonClass } from "@/components/ui/styles";
import { useT } from "@/components/i18n/I18nProvider";
import { AFFILIATE_CODE_PATTERN, AFFILIATE_NAME_MAX, COOKIE_DAYS_MAX, COOKIE_DAYS_MIN, referralLink } from "@/lib/affiliates";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PERCENTS = ["5", "10", "20", "30"];
const WINDOWS = [7, 30, 90];

const codeFrom = (name) =>
  String(name ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 12);

function readPercent(raw) {
  const text = String(raw ?? "").trim().replace(",", ".");
  return /^\d{1,3}(\.\d{1,2})?$/.test(text) ? Number(text) : NaN;
}

export default function AffiliateSetup({ places, cookieDays, onClose }) {
  const t = useT();
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState(null);
  const [percent, setPercent] = useState("10");
  const [days, setDays] = useState(String(cookieDays));
  const [created, setCreated] = useState(null);

  const shownCode = code ?? (codeFrom(name).length >= 2 ? codeFrom(name) : "");

  const partnerErrors = {};
  if (!name.trim()) partnerErrors.name = t("Give the affiliate a name.");
  if (email.trim() && !EMAIL.test(email.trim())) partnerErrors.email = t("Enter a valid email, or leave it empty.");

  const dealErrors = {};
  if (!AFFILIATE_CODE_PATTERN.test(shownCode)) dealErrors.code = t("2 to 32 letters, numbers, - or _");
  const value = readPercent(percent);
  if (!Number.isFinite(value) || value <= 0 || value > 100) dealErrors.percent = t("Above 0 and at most 100, with up to 2 decimals.");
  const windowDays = Number(days);
  if (!Number.isInteger(windowDays) || windowDays < COOKIE_DAYS_MIN || windowDays > COOKIE_DAYS_MAX) dealErrors.days = t("{min} to {max} days", { min: COOKIE_DAYS_MIN, max: COOKIE_DAYS_MAX });

  const submit = async () => {
    if (windowDays !== cookieDays) {
      const saved = await send("/api/affiliates/settings", "PATCH", { cookieDays: windowDays });
      if (saved.failed) return { error: t.api(saved.data.message, "Could not save the window. Try again."), step: "deal" };
    }
    const { data, failed } = await send("/api/affiliates", "POST", { name: name.trim(), email: email.trim(), code: shownCode, commissionPercent: percent.trim() });
    if (failed) return { error: t.api(data.message, "Could not save the affiliate. Try again."), step: /code/i.test(String(data.message)) ? "deal" : "partner" };
    setCreated(data.affiliate);
    router.refresh();
    return null;
  };

  const links = created ? places.map((place) => ({ label: place.label, url: referralLink(place.url, created.code) })).filter((place) => place.url) : [];
  const exampleLink = places[0] ? referralLink(places[0].url, shownCode || "CODE") : null;

  const steps = [
    {
      id: "partner",
      label: t("Partner"),
      title: t("Who sends you buyers?"),
      hint: t("A streamer, a friend or a partner site. They get a link and a code, and earn a share of every sale they bring."),
      errors: partnerErrors,
      content: (show) => (
        <>
          <Field label={t("Name")} error={show ? partnerErrors.name : null} counter={`${name.length}/${AFFILIATE_NAME_MAX}`}>
            {({ id, invalid, describedBy }) => (
              <input
                id={id}
                value={name}
                maxLength={AFFILIATE_NAME_MAX}
                autoComplete="off"
                placeholder={t("Kuba plays")}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
                onChange={(event) => setName(event.target.value)}
                className={inputClass}
              />
            )}
          </Field>
          <Field
            label={t("Their quickpay email")}
            optional
            error={show ? partnerErrors.email : null}
            hint={t("When they sign in to quickpay with this email, they see their own sales and what you owe them.")}
          >
            {({ id, invalid, describedBy }) => (
              <input
                id={id}
                type="email"
                value={email}
                autoComplete="off"
                placeholder="partner@example.com"
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
                onChange={(event) => setEmail(event.target.value)}
                className={inputClass}
              />
            )}
          </Field>
        </>
      ),
    },
    {
      id: "deal",
      label: t("Deal"),
      title: t("What do they earn?"),
      hint: t("Commission is worked out after discounts and refunds. You pay it yourself and mark it as paid here."),
      errors: dealErrors,
      content: (show) => (
        <>
          <Field label={t("Code")} error={show ? dealErrors.code : null} hint={t("Buyers can type it at checkout, and it goes into their link as ?ref=.")}>
            {({ id, invalid, describedBy }) => (
              <input
                id={id}
                value={shownCode}
                maxLength={32}
                autoComplete="off"
                spellCheck={false}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
                onChange={(event) => setCode(event.target.value.toUpperCase().replace(/\s/g, ""))}
                className={`${inputClass} font-mono uppercase tracking-wider`}
              />
            )}
          </Field>
          <Field label={t("Commission")} error={show ? dealErrors.percent : null}>
            {({ id, invalid, describedBy }) => (
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-28">
                  <input
                    id={id}
                    value={percent}
                    inputMode="decimal"
                    autoComplete="off"
                    aria-invalid={invalid || undefined}
                    aria-describedby={describedBy}
                    onChange={(event) => setPercent(event.target.value)}
                    className={`${inputClass} pr-8 tabular-nums`}
                  />
                  <span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-qp-text-3">
                    %
                  </span>
                </div>
                {PERCENTS.map((option) => (
                  <button key={option} type="button" aria-pressed={percent === option} onClick={() => setPercent(option)} className={chipClass(percent === option)}>
                    {option}%
                  </button>
                ))}
              </div>
            )}
          </Field>
          <Field label={t("Days a referral link counts")} error={show ? dealErrors.days : null} hint={t("How long a click on their link still counts. It applies to all your affiliates.")}>
            {({ id, invalid, describedBy }) => (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  id={id}
                  value={days}
                  inputMode="numeric"
                  autoComplete="off"
                  aria-invalid={invalid || undefined}
                  aria-describedby={describedBy}
                  onChange={(event) => setDays(event.target.value.replace(/[^\d]/g, "").slice(0, 3))}
                  className={`${inputClass} w-24! tabular-nums`}
                />
                {WINDOWS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={days === String(option)}
                    onClick={() => setDays(String(option))}
                    className={chipClass(days === String(option))}
                  >
                    {t.n(option, "{count} day", "{count} days")}
                  </button>
                ))}
              </div>
            )}
          </Field>
        </>
      ),
      preview: (
        <PreviewFrame label={t("Preview")} note={t("A sale of 100 in any currency, after discounts and refunds.")}>
          <div aria-hidden="true" className="flex flex-col gap-3 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="font-medium text-qp-text-2">{t("Their link")}</span>
              <span className="min-w-0 truncate font-mono text-qp-hint text-qp-accent-text">{exampleLink ?? `?ref=${shownCode || "CODE"}`}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="font-medium text-qp-text-2">{t("Their code")}</span>
              <span className="rounded-md border border-qp-accent/40 px-2 py-0.5 font-mono text-qp-hint font-semibold text-qp-accent-text">{shownCode || "CODE"}</span>
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-qp-line pt-3">
              <span className="font-semibold text-qp-text">{t("They earn")}</span>
              <span className="text-lg font-semibold tabular-nums text-qp-text">{Number.isFinite(value) ? t.number(Math.round(value * 100) / 100, { maximumFractionDigits: 2 }) : 0}</span>
            </div>
          </div>
        </PreviewFrame>
      ),
    },
  ];

  return (
    <SetupWizard
      title={t("Add an affiliate")}
      intro={t("Give a partner a link and a code. quickpay tracks the sales they bring and what you owe them.")}
      docs={{ href: "/docs#affiliates", label: t("Affiliates guide") }}
      steps={steps}
      dirty={Boolean(name.trim() || email.trim())}
      submitLabel={t("Add affiliate")}
      onSubmit={submit}
      onClose={onClose}
      done={() => (
        <div className="flex flex-col gap-5">
          <DoneHeader title={t("{name} is set up", { name: created.name })}>{t("Send them their link and code. Their sales show up on this page.")}</DoneHeader>
          <Section label={t("Send this to them")}>
            {links.length > 0 ? (
              links.slice(0, 4).map((link) => <CopyRow key={link.url} label={link.label} value={link.url} copyLabel={t("Copy the link for {place}", { place: link.label })} />)
            ) : (
              <Notice
                tone="neutral"
                title={t("No page to link to yet")}
                action={
                  <Link href={setupHref("/dash/websites", "page")} className={buttonClass("secondary", "sm")}>
                    {t("Create a product page")}
                  </Link>
                }
              >
                {t("Links need a website or a published product page. The code works already.")}
              </Notice>
            )}
            <CopyRow
              label={t("Message")}
              value={t("Your code is {code}. Buyers can type it at checkout, or use your link. You earn {percent}% of every sale you bring, after refunds.", {
                code: created.code,
                percent: t.number(created.commissionPercent, { maximumFractionDigits: 2 }),
              })}
              copyLabel={t("Copy the message")}
              multiline
            />
          </Section>
        </div>
      )}
    />
  );
}
