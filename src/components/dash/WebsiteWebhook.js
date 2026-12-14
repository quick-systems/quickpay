"use client";

import { useState } from "react";

import { useToast } from "@/components/ToastContext";
import { usePopup } from "@/components/PopupContext";
import { Badge, Button, Field, inputClass } from "@/components/ui/controls";
import { Panel } from "@/components/dash/ui";
import { webhookUrlError } from "@/lib/website-settings";
import { useT } from "@/components/i18n/I18nProvider";

export default function WebsiteWebhook({ websiteId, initialUrl, secret: initialSecret }) {
  const t = useT();
  const { toast } = useToast();
  const { confirm } = usePopup();
  const [savedUrl, setSavedUrl] = useState(initialUrl);
  const [url, setUrl] = useState(initialUrl);
  const [secret, setSecret] = useState(initialSecret);
  const [revealed, setRevealed] = useState(false);
  const [savingUrl, setSavingUrl] = useState(false);
  const [testing, setTesting] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [urlError, setUrlError] = useState(null);

  const masked = secret ? `${secret.slice(0, 10)}${"•".repeat(Math.max(0, Math.min(24, secret.length - 10)))}` : "";
  const dirty = url.trim() !== savedUrl;
  const localError = t.api(webhookUrlError(url)) || null;
  const shownError = urlError ?? (dirty ? localError : null);

  const saveUrl = async (event) => {
    event.preventDefault();
    if (savingUrl || !dirty) return;
    if (localError) {
      setUrlError(localError);
      return;
    }
    setSavingUrl(true);
    setUrlError(null);
    try {
      const res = await fetch(`/api/websites/${encodeURIComponent(websiteId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ webhookUrl: url.trim() }),
      });
      const data = await res.json().catch(() => ({ error: true }));
      if (data.error || !data.website) {
        setUrlError(t.api(data.message, "Could not save the endpoint. Try again."));
      } else {
        const next = data.website.webhookUrl ?? "";
        setSavedUrl(next);
        setUrl(next);
        toast(next ? t("Webhook saved") : t("Webhook turned off"), next ? t("Payments are posted to your endpoint.") : t("Nothing is posted until you add an endpoint."), {
          type: "success",
        });
      }
    } catch {
      setUrlError(t("Could not reach quickpay. Check your connection and try again."));
    }
    setSavingUrl(false);
  };

  const doRotate = async () => {
    setRotating(true);
    try {
      const res = await fetch(`/api/websites/${encodeURIComponent(websiteId)}/webhook/rotate`, { method: "POST" });
      const data = await res.json().catch(() => ({ error: true }));
      if (data.error || !data.secret) {
        throw new Error(t.api(data.message, "Could not rotate the secret. Try again in a moment."));
      }
      setSecret(data.secret);
      setRevealed(true);
      toast(t("Secret rotated"), t("Update it wherever you verify signatures."), { type: "success" });
    } finally {
      setRotating(false);
    }
  };

  const rotate = () =>
    confirm({
      title: t("Rotate the signing secret?"),
      description: t("The current secret stops working right away. Events signed with the new secret fail verification on your server until you update it there."),
      confirmText: t("Rotate secret"),
      cancelText: t("Keep current"),
      destructive: true,
      onConfirm: doRotate,
    });

  const sendTest = async () => {
    setTesting(true);
    try {
      const res = await fetch(`/api/websites/${encodeURIComponent(websiteId)}/webhook/test`, { method: "POST" });
      const data = await res.json().catch(() => ({ error: true }));
      if (data.error) toast(t("Test failed"), t.api(data.message, "Try again in a moment."), { type: "error" });
      else toast(t("Test delivered"), t("Your endpoint answered {status}.", { status: data.status }), { type: "success" });
    } catch {
      toast(t("Test failed"), t("Check your connection and try again."), { type: "error" });
    }
    setTesting(false);
  };

  const copySecret = async () => {
    try {
      await navigator.clipboard.writeText(secret);
      toast(t("Copied"), t("Signing secret copied to your clipboard."), { type: "success" });
    } catch {
      toast(t("Could not copy"), t("Show the secret and copy it by hand."), { type: "error" });
    }
  };

  return (
    <Panel
      id="website-webhook"
      label={t("PAYMENT WEBHOOK")}
      title={t("Payment events for your server")}
      actions={<Badge tone={savedUrl ? "success" : "neutral"} dot>{savedUrl ? t("On") : t("Off")}</Badge>}
      description={t("quickpay POSTs a signed event to your endpoint when a payment completes or is refunded, so your backend can hand out the purchase. Check the {header} header with the secret below.", {
        header: <span className="font-mono text-white/70">X-Quickpay-Signature</span>,
      })}
    >
      <form onSubmit={saveUrl} noValidate className="mt-6">
        <Field label={t("Endpoint URL")} optional error={shownError} hint={t("Must be https. Leave it empty and save to turn the webhook off.")}>
          {({ id, invalid, describedBy }) => (
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id={id}
                value={url}
                onChange={(event) => {
                  setUrl(event.target.value);
                  setUrlError(null);
                }}
                placeholder="https://api.example.com/quickpay/webhook"
                autoComplete="off"
                inputMode="url"
                spellCheck={false}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
                className={`${inputClass} sm:flex-1`}
              />
              <Button type="submit" variant="primary" busy={savingUrl} disabled={!dirty || Boolean(localError)} className="shrink-0">
                {savingUrl ? t("Saving") : t("Save")}
              </Button>
            </div>
          )}
        </Field>
      </form>

      <div className="mt-6 flex flex-col gap-1.5">
        <p id="secret-label" className="text-sm font-semibold text-white">
          {t("Signing secret")}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <code
            aria-labelledby="secret-label"
            className="min-w-0 flex-1 basis-56 truncate rounded-qp-control border border-qp-line bg-white/5 px-4 py-2.5 font-mono text-xs leading-5 text-white/70"
          >
            {revealed ? secret : masked || "-"}
          </code>
          <Button aria-pressed={revealed} onClick={() => setRevealed((value) => !value)} disabled={!secret}>
            {revealed ? t("Hide") : t("Show")}
          </Button>
          <Button onClick={copySecret} disabled={!secret}>
            {t("Copy")}
          </Button>
          <Button variant="dangerGhost" busy={rotating} onClick={rotate}>
            {t("Rotate")}
          </Button>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/5 pt-5">
        <p className="text-xs font-medium text-white/45">
          {savedUrl ? t("Send a sample event to check that your endpoint answers.") : t("Save an endpoint first, then send a sample event.")}
        </p>
        <Button onClick={sendTest} busy={testing} disabled={!savedUrl}>
          {testing ? t("Sending") : t("Send test event")}
        </Button>
      </div>
    </Panel>
  );
}
