"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { useToast } from "@/components/ToastContext";
import { Button, Field, inputClass } from "@/components/ui/controls";
import { Panel } from "@/components/dash/ui";
import { WEBSITE_NAME_MAX, websiteName } from "@/lib/website-name";
import { useT } from "@/components/i18n/I18nProvider";

export default function LinkOnlySettings({ websiteId, initialName }) {
  const t = useT();
  const router = useRouter();
  const { toast } = useToast();
  const [saved, setSaved] = useState(initialName ?? "");
  const [name, setName] = useState(initialName ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const check = websiteName(name);
  const fieldError = check.error ? t.api(check.error) : check.value ? null : t("Give your shop a name");
  const dirty = name.trim() !== saved;

  const save = async (event) => {
    event.preventDefault();
    if (busy || fieldError || !dirty) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/websites/${encodeURIComponent(websiteId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: check.value }),
      });
      const data = await response.json().catch(() => ({ error: true }));
      if (data.error || !data.website) {
        setError(t.api(data.message, "Could not save the name. Try again."));
      } else {
        setSaved(data.website.name ?? "");
        setName(data.website.name ?? "");
        toast(t("Saved"), t("Your shop name is updated."), { type: "success" });
        router.refresh();
      }
    } catch {
      setError(t("Could not reach quickpay. Check your connection and try again."));
    }
    setBusy(false);
  };

  return (
    <Panel
      id="website-general"
      label={t("GENERAL")}
      title={t("Shop name")}
      description={t("This shop sells through product pages only, so it has no website address. Buyers come back to the product page after paying.")}
    >
      <form onSubmit={save} noValidate className="mt-6 flex flex-col gap-4">
        <Field
          label={t("Name")}
          error={dirty ? fieldError : null}
          hint={t("Shown in your dashboard and sales. On the pages, the shop name from the page design wins.")}
          counter={`${name.length}/${WEBSITE_NAME_MAX}`}
        >
          {({ id, invalid, describedBy }) => (
            <input
              id={id}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setError(null);
              }}
              maxLength={WEBSITE_NAME_MAX}
              autoComplete="off"
              aria-invalid={invalid || undefined}
              aria-describedby={describedBy}
              className={inputClass}
            />
          )}
        </Field>
        {error && (
          <p role="alert" className="rounded-qp-control border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-300">
            {error}
          </p>
        )}
        <div className="flex justify-end">
          <Button type="submit" variant="primary" busy={busy} disabled={!dirty || Boolean(fieldError)}>
            {t("Save name")}
          </Button>
        </div>
      </form>
    </Panel>
  );
}
