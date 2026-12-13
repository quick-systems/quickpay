"use client";

import { useState } from "react";

import { useToast } from "@/components/ToastContext";
import { usePopup } from "@/components/PopupContext";
import { Badge, Button, Field, inputClass } from "@/components/ui/controls";
import { Panel } from "@/components/dash/ui";
import { webhookUrlError } from "@/lib/website-settings";

export default function WebsiteWebhook({ websiteId, initialUrl, secret: initialSecret }) {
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
  const localError = webhookUrlError(url);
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
        setUrlError(data.message || "Could not save the endpoint. Try again.");
      } else {
        const next = data.website.webhookUrl ?? "";
        setSavedUrl(next);
        setUrl(next);
        toast(next ? "Webhook saved" : "Webhook turned off", next ? "Payments are posted to your endpoint." : "Nothing is posted until you add an endpoint.", {
          type: "success",
        });
      }
    } catch {
      setUrlError("Could not reach quickpay. Check your connection and try again.");
    }
    setSavingUrl(false);
  };

  const doRotate = async () => {
    setRotating(true);
    try {
      const res = await fetch(`/api/websites/${encodeURIComponent(websiteId)}/webhook/rotate`, { method: "POST" });
      const data = await res.json().catch(() => ({ error: true }));
      if (data.error || !data.secret) {
        throw new Error(data.message || "Could not rotate the secret. Try again in a moment.");
      }
      setSecret(data.secret);
      setRevealed(true);
      toast("Secret rotated", "Update it wherever you verify signatures.", { type: "success" });
    } finally {
      setRotating(false);
    }
  };

  const rotate = () =>
    confirm({
      title: "Rotate the signing secret?",
      description:
        "The current secret stops working right away. Events signed with the new secret fail verification on your server until you update it there.",
      confirmText: "Rotate secret",
      cancelText: "Keep current",
      destructive: true,
      onConfirm: doRotate,
    });

  const sendTest = async () => {
    setTesting(true);
    try {
      const res = await fetch(`/api/websites/${encodeURIComponent(websiteId)}/webhook/test`, { method: "POST" });
      const data = await res.json().catch(() => ({ error: true }));
      if (data.error) toast("Test failed", data.message || "Try again in a moment.", { type: "error" });
      else toast("Test delivered", `Your endpoint answered ${data.status}.`, { type: "success" });
    } catch {
      toast("Test failed", "Check your connection and try again.", { type: "error" });
    }
    setTesting(false);
  };

  const copySecret = async () => {
    try {
      await navigator.clipboard.writeText(secret);
      toast("Copied", "Signing secret copied to your clipboard.", { type: "success" });
    } catch {
      toast("Could not copy", "Show the secret and copy it by hand.", { type: "error" });
    }
  };

  return (
    <Panel
      id="website-webhook"
      label="PAYMENT WEBHOOK"
      title="Payment events for your server"
      actions={<Badge tone={savedUrl ? "success" : "neutral"} dot>{savedUrl ? "On" : "Off"}</Badge>}
      description={
        <>
          quickpay POSTs a signed event to your endpoint when a payment completes or is refunded, so your backend can hand
          out the purchase. Check the <span className="font-mono text-white/70">X-Quickpay-Signature</span> header with
          the secret below.
        </>
      }
    >
      <form onSubmit={saveUrl} noValidate className="mt-6">
        <Field label="Endpoint URL" optional error={shownError} hint="Must be https. Leave it empty and save to turn the webhook off.">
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
                {savingUrl ? "Saving" : "Save"}
              </Button>
            </div>
          )}
        </Field>
      </form>

      <div className="mt-6 flex flex-col gap-1.5">
        <p id="secret-label" className="text-sm font-bold text-white">
          Signing secret
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <code
            aria-labelledby="secret-label"
            className="min-w-0 flex-1 basis-56 truncate rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 font-mono text-xs leading-5 text-white/70"
          >
            {revealed ? secret : masked || "-"}
          </code>
          <Button aria-pressed={revealed} onClick={() => setRevealed((value) => !value)} disabled={!secret}>
            {revealed ? "Hide" : "Show"}
          </Button>
          <Button onClick={copySecret} disabled={!secret}>
            Copy
          </Button>
          <Button variant="dangerGhost" busy={rotating} onClick={rotate}>
            Rotate
          </Button>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/5 pt-5">
        <p className="text-xs font-medium text-white/45">
          {savedUrl ? "Send a sample event to check that your endpoint answers." : "Save an endpoint first, then send a sample event."}
        </p>
        <Button onClick={sendTest} busy={testing} disabled={!savedUrl}>
          {testing ? "Sending" : "Send test event"}
        </Button>
      </div>
    </Panel>
  );
}
