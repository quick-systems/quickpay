"use client";

import LanguagePicker from "@/components/i18n/LanguagePicker";
import { Field } from "@/components/ui/controls";
import { useT } from "@/components/i18n/I18nProvider";
import { localeInfo } from "@/lib/locales";

// The language of one product. Null, the first row, means the language of the website the product belongs to.
export default function LanguageField({ value, onChange, siteLocale = "en", disabled = false, hint = null, className }) {
  const t = useT();
  return (
    <Field label={t("Language")} hint={hint ?? t("Used on the product page, in the popup and on the Stripe checkout.")} className={className}>
      {({ id, describedBy }) => (
        <LanguagePicker
          id={id}
          describedBy={describedBy}
          variant="field"
          align="left"
          label={t("Language")}
          value={value ?? null}
          onChange={onChange}
          disabled={disabled}
          inherit={{ label: t("Same as the website ({language})", { language: localeInfo(siteLocale).label }) }}
        />
      )}
    </Field>
  );
}

// A goal bar has no website of its own: left open, it speaks the language of the page it stands on.
export function GoalLanguageField({ value, onChange, label = null, disabled = false }) {
  const t = useT();
  const name = label ?? t("Language on the bar");
  return (
    <Field label={name} hint={t("On stream there is no page to follow, so the bar is in English until you pick a language.")}>
      {({ id, describedBy }) => (
        <LanguagePicker
          id={id}
          describedBy={describedBy}
          variant="field"
          align="left"
          label={name}
          value={value ?? null}
          onChange={onChange}
          disabled={disabled}
          inherit={{ label: t("Same as the page it is on") }}
        />
      )}
    </Field>
  );
}
