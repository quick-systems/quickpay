"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { useToast } from "@/components/ToastContext";
import { Button, Field, inputClass } from "@/components/ui/controls";
import { Panel } from "@/components/dash/ui";
import { WEBSITE_NAME_MAX, websiteChanges, websiteFormErrors } from "@/lib/website-settings";

export default function WebsiteSettings({ websiteId, initialDomain, initialRedirectUrl, initialName }) {
  const router = useRouter();
  const { toast } = useToast();
  const [saved, setSaved] = useState({ domain: initialDomain, redirectUrl: initialRedirectUrl ?? null, name: initialName ?? null });
  const [name, setName] = useState(initialName ?? "");
  const [domain, setDomain] = useState(initialDomain);
  const [redirectUrl, setRedirectUrl] = useState(initialRedirectUrl ?? "");
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState(null);
  const [saving, setSaving] = useState(false);

  const draft = { domain, redirectUrl, name };
  const errors = websiteFormErrors(draft);
  const changes = websiteChanges(saved, draft);
  const dirty = Object.keys(changes).length > 0 || domain.trim() !== saved.domain || name.trim() !== (saved.name ?? "");
  const invalid = Boolean(errors.domain || errors.redirectUrl || errors.name);
  const show = touched || dirty;
  const moving = "domain" in changes;
  const origin = errors.origin;
  const typed = domain.trim().replace(/\/+$/, "");
  const trimmedPath = Boolean(origin && typed && origin !== typed);

  const reset = () => {
    setDomain(saved.domain);
    setName(saved.name ?? "");
    setRedirectUrl(saved.redirectUrl ?? "");
    setTouched(false);
    setServerError(null);
  };

  const save = async (event) => {
    event.preventDefault();
    setTouched(true);
    if (saving || invalid) return;
    if (Object.keys(changes).length === 0) {
      reset();
      return;
    }
    setSaving(true);
    setServerError(null);
    try {
      const response = await fetch(`/api/websites/${encodeURIComponent(websiteId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(changes),
      });
      const data = await response.json().catch(() => ({ error: true }));
      if (data.error || !data.website) {
        setServerError(data.message || "Could not save the website. Try again.");
      } else {
        const next = { domain: data.website.domain, redirectUrl: data.website.redirectUrl ?? null, name: data.website.name ?? null };
        setSaved(next);
        setDomain(next.domain);
        setName(next.name ?? "");
        setRedirectUrl(next.redirectUrl ?? "");
        setTouched(false);
        toast("Website saved", moving ? `The website address is now ${next.domain}.` : "Your changes are saved.", { type: "success" });
        router.refresh();
      }
    } catch {
      setServerError("Could not reach quickpay. Check your connection and try again.");
    }
    setSaving(false);
  };

  return (
    <Panel id="website-general" label="GENERAL" title="Name, address and return page" description="How the site is labelled, where you sell from, and where buyers go after paying when the checkout does not say.">
      <form onSubmit={save} noValidate className="mt-6 flex flex-col gap-5">
        <Field
          label="Name"
          optional
          error={show ? errors.name : null}
          hint={`Shown in your dashboard and sales. Empty uses ${origin ?? "the address"}.`}
        >
          {({ id, invalid: bad, describedBy }) => (
            <input
              id={id}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setServerError(null);
              }}
              onBlur={() => setTouched(true)}
              placeholder={origin ? new URL(origin).host : "My shop"}
              autoComplete="off"
              maxLength={WEBSITE_NAME_MAX}
              aria-invalid={bad || undefined}
              aria-describedby={describedBy}
              className={inputClass}
            />
          )}
        </Field>

        <Field
          label="Website address"
          error={show ? errors.domain : null}
          hint={
            trimmedPath
              ? `Saved as ${origin}. Only the origin counts, so the path is dropped.`
              : "Include the port for local testing, for example http://localhost:3000. Buyers are only ever sent back to this origin."
          }
        >
          {({ id, invalid: bad, describedBy }) => (
            <input
              id={id}
              value={domain}
              onChange={(event) => {
                setDomain(event.target.value);
                setServerError(null);
              }}
              onBlur={() => setTouched(true)}
              placeholder="https://shop.example.com"
              autoComplete="url"
              inputMode="url"
              spellCheck={false}
              maxLength={200}
              aria-invalid={bad || undefined}
              aria-describedby={describedBy}
              className={inputClass}
            />
          )}
        </Field>

        <Field
          label="Fallback return page"
          optional
          error={show ? errors.redirectUrl : null}
          hint={`The snippet sends buyers back to the page they bought on. This page is used when a checkout arrives without one, for example from your own server. Empty means ${origin ?? "your home page"}.`}
        >
          {({ id, invalid: bad, describedBy }) => (
            <input
              id={id}
              value={redirectUrl}
              onChange={(event) => {
                setRedirectUrl(event.target.value);
                setServerError(null);
              }}
              onBlur={() => setTouched(true)}
              placeholder={`${origin ?? "https://shop.example.com"}/thanks`}
              autoComplete="off"
              inputMode="url"
              spellCheck={false}
              maxLength={500}
              aria-invalid={bad || undefined}
              aria-describedby={describedBy}
              className={inputClass}
            />
          )}
        </Field>

        {moving && !errors.domain && (
          <p className="qp-dash-enter rounded-xl border border-amber-400/25 bg-amber-400/[0.06] px-4 py-3 text-sm font-medium text-amber-100/80">
            Checkouts will only send buyers back to {origin} from now on. If the fallback return page lives on the old address, change or clear it too.
          </p>
        )}

        {serverError && (
          <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-300">
            {serverError}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2 border-t border-white/5 pt-5">
          <Button type="submit" variant="primary" busy={saving} disabled={!dirty || invalid}>
            {saving ? "Saving" : "Save changes"}
          </Button>
          {dirty && !saving && (
            <Button variant="ghost" onClick={reset}>
              Undo
            </Button>
          )}
        </div>
      </form>
    </Panel>
  );
}
