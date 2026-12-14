"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import SetupWizard from "@/components/dash/setup/SetupWizard";
import { CopyRow, DoneHeader, PreviewFrame, Section, chipClass, send } from "@/components/dash/setup/parts";
import { Button, Field, inputClass } from "@/components/ui/controls";
import { segmentClass, segmentGroupClass } from "@/components/ui/styles";
import { useT } from "@/components/i18n/I18nProvider";
import { CURRENCY_CODES, ZERO_DECIMAL, fromMinorUnits, toMinorUnits } from "@/lib/currencies";
import { CODE_PATTERN, applyCode } from "@/lib/discounts";

const READABLE = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function randomCode(length = 8) {
  const bytes = new Uint32Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (value) => READABLE[value % READABLE.length]).join("");
}

const readNumber = (raw) => {
  const text = String(raw ?? "").replace(/\s/g, "").replace(",", ".");
  return /^\d+(\.\d{1,2})?$/.test(text) ? Number(text) : NaN;
};

export default function DiscountSetup({ place, onClose }) {
  const t = useT();
  const router = useRouter();
  const website = place.kind === "website";
  const products = place.buttons ?? [];
  const [code, setCode] = useState(() => randomCode());
  const [kind, setKind] = useState("percent");
  const [percent, setPercent] = useState("10");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(place.currency ?? "EUR");
  const [maxUses, setMaxUses] = useState("");
  const [expires, setExpires] = useState("");
  const [scope, setScope] = useState("all");
  const [picked, setPicked] = useState([]);
  const [created, setCreated] = useState(null);

  const codeErrors = {};
  const normal = code.trim().toUpperCase();
  if (!normal) codeErrors.code = t("Enter a code");
  else if (!CODE_PATTERN.test(normal)) codeErrors.code = t("2 to 32 letters, numbers, - or _");
  if (kind === "percent") {
    const value = Number(percent);
    if (percent === "" || !Number.isInteger(value) || value < 1 || value > 100) codeErrors.value = t("Whole number from 1 to 100");
  } else {
    const value = readNumber(amount);
    if (!Number.isFinite(value) || value <= 0) codeErrors.value = t("Enter the amount to take off");
    else if (ZERO_DECIMAL.has(currency) && !Number.isInteger(value)) codeErrors.value = t("Whole {currency} only", { currency });
  }

  const limitErrors = {};
  if (maxUses !== "") {
    const uses = Number(maxUses);
    if (!Number.isInteger(uses) || uses < 1) limitErrors.maxUses = t("Whole number above 0, or leave empty");
  }
  if (expires && new Date(`${expires}T23:59:59`) <= new Date()) limitErrors.expires = t("Pick a day from today on");
  if (website && scope === "some" && picked.length === 0) limitErrors.products = t("Pick at least one product");

  const sample = products.find((product) => !product.tip && (kind === "percent" || product.currency === currency)) ?? null;
  const sampleCurrency = sample?.currency ?? currency;
  const samplePrice = sample?.price ?? (ZERO_DECIMAL.has(sampleCurrency) ? 5000 : 20);
  const result = applyCode(
    kind === "percent"
      ? { active: true, kind: "percent", percentOff: Number(percent) || 0 }
      : { active: true, kind: "amount", amountOff: readNumber(amount) || 0, currency },
    { amountMinor: toMinorUnits(samplePrice, sampleCurrency), currency: sampleCurrency }
  );
  const off = kind === "percent" ? `-${Number(percent) || 0}%` : `-${t.money(readNumber(amount) || 0, currency)}`;

  const submit = async () => {
    const body = website
      ? {
          code: normal,
          kind,
          ...(kind === "percent" ? { percentOff: Number(percent) } : { amountOff: amount, currency }),
          maxUses: maxUses === "" ? null : Number(maxUses),
          expiresAt: expires ? new Date(`${expires}T23:59:59`).toISOString() : null,
          productIds: scope === "some" ? picked : [],
        }
      : { code: normal, percentOff: Number(percent), maxUses: maxUses === "" ? null : Number(maxUses) };
    const url = website ? `/api/websites/${encodeURIComponent(place.id)}/codes` : `/api/guilds/${encodeURIComponent(place.id)}/codes`;
    const { data, failed } = await send(url, "POST", body);
    if (failed) return { error: t.api(data.message, "Could not create the code. Try again."), step: /code|exists/i.test(String(data.message)) ? "code" : undefined };
    setCreated(data.code);
    router.refresh();
    return null;
  };

  const steps = [
    {
      id: "code",
      label: t("Discount"),
      title: t("What does the code take off?"),
      hint: website
        ? t("Buyers type it in the checkout. It works on the buttons and product pages of {place}.", { place: place.name })
        : t("Members type it in /buy in {place}.", { place: place.name }),
      errors: codeErrors,
      content: (show) => (
        <>
          <Field label={t("Code")} error={show ? codeErrors.code : null} hint={t("Letters, numbers, - or _. Buyers can type it in any case.")}>
            {({ id, invalid, describedBy }) => (
              <div className="flex gap-2">
                <input
                  id={id}
                  value={code}
                  maxLength={32}
                  autoComplete="off"
                  spellCheck={false}
                  aria-invalid={invalid || undefined}
                  aria-describedby={describedBy}
                  onChange={(event) => setCode(event.target.value.toUpperCase().replace(/\s/g, ""))}
                  className={`${inputClass} font-mono uppercase tracking-wider`}
                />
                <Button onClick={() => setCode(randomCode())}>{t("New random code")}</Button>
              </div>
            )}
          </Field>
          {website && (
            <div role="radiogroup" aria-label={t("Discount type")} className={`${segmentGroupClass} max-w-sm`}>
              {[
                ["percent", t("Percent")],
                ["amount", t("Fixed amount")],
              ].map(([key, label]) => (
                <button key={key} type="button" role="radio" aria-checked={kind === key} onClick={() => setKind(key)} className={`flex-1 ${segmentClass(kind === key)}`}>
                  {label}
                </button>
              ))}
            </div>
          )}
          {kind === "percent" ? (
            <Field label={t("Percent off")} error={show ? codeErrors.value : null}>
              {({ id, invalid, describedBy }) => (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    id={id}
                    value={percent}
                    inputMode="numeric"
                    autoComplete="off"
                    aria-invalid={invalid || undefined}
                    aria-describedby={describedBy}
                    onChange={(event) => setPercent(event.target.value.replace(/[^\d]/g, "").slice(0, 3))}
                    className={`${inputClass} w-24 tabular-nums`}
                  />
                  {[10, 15, 25, 50].map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setPercent(String(value))}
                      aria-pressed={percent === String(value)}
                      className={chipClass(percent === String(value))}
                    >
                      {value}%
                    </button>
                  ))}
                </div>
              )}
            </Field>
          ) : (
            <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
              <Field label={t("Amount off")} error={show ? codeErrors.value : null}>
                {({ id, invalid, describedBy }) => (
                  <input
                    id={id}
                    value={amount}
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder={ZERO_DECIMAL.has(currency) ? "500" : "5"}
                    aria-invalid={invalid || undefined}
                    aria-describedby={describedBy}
                    onChange={(event) => setAmount(event.target.value)}
                    className={`${inputClass} tabular-nums`}
                  />
                )}
              </Field>
              <Field label={t("Currency")}>
                {({ id }) => (
                  <select id={id} value={currency} onChange={(event) => setCurrency(event.target.value)} className={`${inputClass} cursor-pointer [&>option]:bg-qp-surface`}>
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
        </>
      ),
      preview: (
        <PreviewFrame label={t("PREVIEW")} note={sample ? t("With {name} as the example.", { name: sample.name }) : t("With a sample price.")}>
          <div aria-hidden="true" className="flex flex-col gap-2 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="font-medium text-white/55">{sample?.name ?? t("Sample item")}</span>
              <span className="font-semibold tabular-nums text-white">{t.money(samplePrice, sampleCurrency)}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="rounded-md border border-qp-accent/40 px-2 py-0.5 font-mono text-xs font-semibold text-qp-accent-text">{normal || "CODE"}</span>
              <span className="font-semibold tabular-nums text-emerald-300">{result.ok ? `-${t.money(fromMinorUnits(result.discountMinor, sampleCurrency), sampleCurrency)}` : off}</span>
            </div>
            <div className="mt-1 flex items-center justify-between gap-3 border-t border-qp-line pt-3">
              <span className="font-semibold text-white">{t("Buyer pays")}</span>
              <span className="text-lg font-semibold tabular-nums text-white">
                {t.money(result.ok ? fromMinorUnits(result.totalMinor, sampleCurrency) : samplePrice, sampleCurrency)}
              </span>
            </div>
          </div>
        </PreviewFrame>
      ),
    },
    {
      id: "limits",
      label: t("Limits"),
      title: t("Any limits?"),
      hint: t("Everything here is optional. Without limits the code works until you switch it off."),
      errors: limitErrors,
      content: (show) => (
        <>
          <div className={`grid gap-3 ${website ? "sm:grid-cols-2" : ""}`}>
            <Field label={t("Max uses")} optional error={show ? limitErrors.maxUses : null} hint={t("Each paid order uses it once.")}>
              {({ id, invalid, describedBy }) => (
                <input
                  id={id}
                  value={maxUses}
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder={t("Unlimited")}
                  aria-invalid={invalid || undefined}
                  aria-describedby={describedBy}
                  onChange={(event) => setMaxUses(event.target.value.replace(/[^\d]/g, ""))}
                  className={`${inputClass} tabular-nums`}
                />
              )}
            </Field>
            {website && (
              <Field label={t("Last day")} optional error={show ? limitErrors.expires : null} hint={t("Works until the end of that day.")}>
                {({ id, invalid, describedBy }) => (
                  <input
                    id={id}
                    type="date"
                    value={expires}
                    aria-invalid={invalid || undefined}
                    aria-describedby={describedBy}
                    onChange={(event) => setExpires(event.target.value)}
                    className={`${inputClass} [color-scheme:dark]`}
                  />
                )}
              </Field>
            )}
          </div>
          {website && products.length > 0 && (
            <fieldset className="flex min-w-0 flex-col gap-2">
              <legend className="mb-1 text-sm font-semibold text-white">{t("Works on")}</legend>
              <div role="radiogroup" aria-label={t("Works on")} className={`${segmentGroupClass} max-w-sm`}>
                {[
                  ["all", t("Every product")],
                  ["some", t("Only some")],
                ].map(([key, label]) => (
                  <button key={key} type="button" role="radio" aria-checked={scope === key} onClick={() => setScope(key)} className={`flex-1 ${segmentClass(scope === key)}`}>
                    {label}
                  </button>
                ))}
              </div>
              {scope === "some" && (
                <div className="flex flex-col gap-1.5">
                  {products.map((product) => (
                    <label key={product.id} className="flex cursor-pointer items-center gap-3 rounded-qp-control border border-qp-line bg-white/[0.03] px-3 py-2.5">
                      <input
                        type="checkbox"
                        checked={picked.includes(product.id)}
                        onChange={() => setPicked((list) => (list.includes(product.id) ? list.filter((id) => id !== product.id) : [...list, product.id]))}
                        className="h-4 w-4 shrink-0 accent-qp-accent"
                      />
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-white">{product.name}</span>
                    </label>
                  ))}
                  {show && limitErrors.products && (
                    <p role="alert" className="text-xs font-medium text-red-400">
                      {limitErrors.products}
                    </p>
                  )}
                </div>
              )}
            </fieldset>
          )}
        </>
      ),
    },
  ];

  return (
    <SetupWizard
      title={t("New discount code")}
      intro={website ? t("For the checkout buttons and product pages of {place}.", { place: place.name }) : t("For /buy in {place}.", { place: place.name })}
      docs={{ href: website ? "/docs#website-discounts" : "/docs#discount-codes", label: t("Discount codes guide") }}
      steps={steps}
      dirty={maxUses !== "" || amount !== "" || expires !== ""}
      submitLabel={t("Create code")}
      onSubmit={submit}
      onClose={onClose}
      done={() => (
        <div className="flex flex-col gap-5">
          <DoneHeader title={t("{code} is live", { code: created.code })}>
            {website ? t("The checkout now shows a code field. Share the code with your buyers.") : t("Members can use it in /buy right away.")}
          </DoneHeader>
          <Section label={t("SHARE")}>
            <CopyRow label={t("CODE")} value={created.code} copyLabel={t("Copy the code")} />
            <CopyRow
              label={t("READY TO POST")}
              value={
                website
                  ? t("Use the code {code} at checkout and get {off} off.", { code: created.code, off: kind === "percent" ? `${created.percentOff}%` : t.money(created.amountOff, created.currency) })
                  : t("Use the code {code} in /buy and get {off} off.", { code: created.code, off: `${created.percentOff}%` })
              }
              copyLabel={t("Copy the message")}
              multiline
            />
          </Section>
        </div>
      )}
    />
  );
}
