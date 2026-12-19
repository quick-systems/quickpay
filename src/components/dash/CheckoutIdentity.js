"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";

import { useToast } from "@/components/ToastContext";
import { Badge, Button, Field } from "@/components/ui/controls";
import { inputClass } from "@/components/ui/styles";
import { Panel } from "@/components/dash/ui";
import { useT } from "@/components/i18n/I18nProvider";

const LIMITS = { displayName: 100, url: 500, message: 500 };

/**
 * A website's own name, logo, icon and pay-button note on Stripe Checkout. Account-wide branding stays
 * free in the seller's Stripe settings; this panel is the per-website override Pro and Network add.
 */
export default function CheckoutIdentity({ websiteId, initial, allowed, canEdit = true }) {
  const t = useT();
  const router = useRouter();
  const { toast } = useToast();
  const [values, setValues] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [errors, setErrors] = useState([]);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(values) !== JSON.stringify(saved);
  const anySaved = Object.values(saved).some(Boolean);
  const editable = allowed && canEdit;
  const set = (key) => (event) => setValues((current) => ({ ...current, [key]: event.target.value }));

  async function save(next = values) {
    setSaving(true);
    setErrors([]);
    try {
      const res = await fetch(`/api/websites/${encodeURIComponent(websiteId)}/checkout-identity`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
      const data = await res.json().catch(() => ({ error: true }));
      if (data.error) {
        setErrors(data.errors?.length ? data.errors : [data.message]);
        toast(t("Could not save the checkout details"), t.api(data.message, "Try again in a moment."), { type: "error" });
      } else {
        const fresh = {
          displayName: data.identity.checkoutDisplayName ?? "",
          logoUrl: data.identity.checkoutLogoUrl ?? "",
          iconUrl: data.identity.checkoutIconUrl ?? "",
          message: data.identity.checkoutMessage ?? "",
        };
        setValues(fresh);
        setSaved(fresh);
        toast(t("Checkout details saved"), t("New checkouts for this website use them."), { type: "success" });
        router.refresh();
      }
    } catch {
      toast(t("Could not save the checkout details"), t("Check your connection and try again."), { type: "error" });
    }
    setSaving(false);
  }

  const clear = () => save({ displayName: "", logoUrl: "", iconUrl: "", message: "" });

  return (
    <Panel
      id="checkout-identity"
      label={t("CHECKOUT IDENTITY")}
      title={t("This website's name and logo on Stripe Checkout")}
      description={
        <>
          {t("Your Stripe account branding (logo, icon, colours and business name) already applies to every checkout, free, from Stripe's branding settings. Here you can give this website its own name, logo and icon, and a short note by the pay button.")}{" "}
          {t("Stripe decides the layout: there is no custom CSS on Stripe Checkout.")}
        </>
      }
      actions={!allowed ? <Badge tone="accent">{t("Pro and Network")}</Badge> : null}
    >
      {!allowed && (
        <p className="mt-4 text-sm text-white/60">
          {t("A name, logo, icon and note per website come with the Pro and Network plans.")}{" "}
          <Link href="/dash/account#plan" className="font-semibold text-qp-accent-text underline-offset-4 hover:underline">
            {t("See plans")}
          </Link>
        </p>
      )}
      <form
        className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (dirty && editable && !saving) save();
        }}
      >
        <Field label={t("Business name")} optional hint={t("Shown at the top of the checkout. Receipts and terms still use your Stripe business name.")}>
          {({ id, describedBy }) => (
            <input id={id} aria-describedby={describedBy} className={inputClass} value={values.displayName} onChange={set("displayName")} maxLength={LIMITS.displayName} disabled={!editable || saving} />
          )}
        </Field>
        <Field label={t("Note by the pay button")} optional hint={t("For example delivery times or what happens after paying. Plain text.")}>
          {({ id, describedBy }) => (
            <input id={id} aria-describedby={describedBy} className={inputClass} value={values.message} onChange={set("message")} maxLength={LIMITS.message} disabled={!editable || saving} />
          )}
        </Field>
        <Field label={t("Logo link")} optional hint={t("An https:// link to a PNG or JPG Stripe can download.")}>
          {({ id, describedBy }) => (
            <input id={id} type="url" inputMode="url" aria-describedby={describedBy} className={inputClass} value={values.logoUrl} onChange={set("logoUrl")} maxLength={LIMITS.url} placeholder="https://" disabled={!editable || saving} />
          )}
        </Field>
        <Field label={t("Icon link")} optional hint={t("A square image works best.")}>
          {({ id, describedBy }) => (
            <input id={id} type="url" inputMode="url" aria-describedby={describedBy} className={inputClass} value={values.iconUrl} onChange={set("iconUrl")} maxLength={LIMITS.url} placeholder="https://" disabled={!editable || saving} />
          )}
        </Field>
        {errors.length > 0 && (
          <ul role="alert" className="md:col-span-2 list-disc pl-5 text-xs font-medium text-red-400">
            {errors.map((error) => (
              <li key={error}>{t.api(error)}</li>
            ))}
          </ul>
        )}
        <p className="text-xs text-white/45 md:col-span-2">
          {t("If Stripe cannot load an image or refuses a value, the checkout opens without these details so no sale is lost.")}
        </p>
        <div className="flex flex-wrap gap-2 md:col-span-2">
          <Button type="submit" variant="primary" busy={saving} disabled={!dirty || !editable}>
            {t("Save")}
          </Button>
          {anySaved && canEdit && (
            <Button onClick={clear} disabled={saving}>
              {t("Use Stripe account branding")}
            </Button>
          )}
        </div>
      </form>
    </Panel>
  );
}
