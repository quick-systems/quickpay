"use client";

import { useState } from "react";
import { useToast } from "@/components/ToastContext";
import { usePopup } from "@/components/PopupContext";

const INPUT =
  "w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm font-medium text-white outline-none duration-200 placeholder:text-white/25 focus:border-[#b66dff]/40";
const GHOST =
  "cursor-pointer rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm font-bold text-white/80 duration-200 hover:border-[#b66dff]/40 hover:text-white disabled:cursor-not-allowed disabled:opacity-50";

export default function WebsiteWebhook({ websiteId, initialUrl, secret: initialSecret }) {
  const { toast } = useToast();
  const { confirm } = usePopup();
  const [url, setUrl] = useState(initialUrl);
  const [secret, setSecret] = useState(initialSecret);
  const [revealed, setRevealed] = useState(false);
  const [savingUrl, setSavingUrl] = useState(false);
  const [testing, setTesting] = useState(false);
  const [rotating, setRotating] = useState(false);

  const masked = secret ? `${secret.slice(0, 10)}${"•".repeat(Math.max(0, secret.length - 10))}` : "";

  const saveUrl = async () => {
    setSavingUrl(true);
    try {
      const res = await fetch(`/api/websites/${websiteId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ webhookUrl: url }),
      });
      const data = await res.json();
      if (data.error) toast("Could not save", data.message || "Try again in a moment.", { type: "error" });
      else toast("Saved", url ? "Payments will be posted to your endpoint." : "Webhook disabled.", { type: "success" });
    } catch {
      toast("Could not save", "Check your connection and try again.", { type: "error" });
    }
    setSavingUrl(false);
  };

  const doRotate = async () => {
    setRotating(true);
    try {
      const res = await fetch(`/api/websites/${websiteId}/webhook/rotate`, { method: "POST" });
      const data = await res.json();
      if (data.error || !data.secret) {
        toast("Could not rotate the secret", data.message || "Try again in a moment.", { type: "error" });
      } else {
        setSecret(data.secret);
        setRevealed(true);
        toast("Secret rotated", "Update it wherever you verify signatures.", { type: "success" });
      }
    } catch {
      toast("Could not rotate the secret", "Check your connection and try again.", { type: "error" });
    }
    setRotating(false);
  };

  const rotate = () =>
    confirm({
      title: "Rotate the signing secret?",
      description:
        "The current secret stops working right away. Payment events signed with the new secret fail verification on your server until you update it there.",
      confirmText: "Rotate secret",
      cancelText: "Keep current",
      destructive: true,
      onConfirm: doRotate,
    });

  const sendTest = async () => {
    setTesting(true);
    try {
      const res = await fetch(`/api/websites/${websiteId}/webhook/test`, { method: "POST" });
      const data = await res.json();
      if (data.error) toast("Test failed", data.message || "Try again in a moment.", { type: "error" });
      else toast("Test delivered", `Your endpoint responded ${data.status}.`, { type: "success" });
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
    <section aria-labelledby="webhook-title" className="rounded-2xl border border-white/10 bg-[#0d0a12] p-6 sm:p-8">
      <p className="font-mono text-[10px] tracking-[0.3em] text-white/45">PAYMENT WEBHOOK</p>
      <h2 id="webhook-title" className="mt-3 text-xl font-bold text-white">
        Receive payment data on your server
      </h2>
      <p className="mt-2 text-sm font-medium text-white/50">
        We POST a signed event to your endpoint the moment a payment completes or is refunded, so your backend can
        grant the purchase automatically. Verify the <span className="font-mono text-white/70">X-Quickpay-Signature</span>{" "}
        header with the secret below.
      </p>

      <label htmlFor="webhookUrl" className="mt-6 block text-sm font-bold text-white">
        Endpoint URL
      </label>
      <div className="mt-3 flex flex-col gap-3 sm:flex-row">
        <input
          id="webhookUrl"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://yourserver.com/quickpay/webhook"
          autoComplete="off"
          className={`${INPUT} sm:flex-1`}
        />
        <button
          onClick={saveUrl}
          disabled={savingUrl}
          className="shrink-0 cursor-pointer rounded-xl bg-[#611aa8] px-6 py-3 text-sm font-bold text-white duration-200 hover:bg-[#7a2bcc] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {savingUrl ? "Saving..." : "Save"}
        </button>
      </div>

      <p id="secret-label" className="mt-6 block text-sm font-bold text-white">
        Signing secret
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <code aria-labelledby="secret-label" className="min-w-0 flex-1 basis-48 truncate rounded-xl border border-white/10 bg-white/5 px-4 py-3 font-mono text-xs text-white/70">
          {revealed ? secret : masked || "-"}
        </code>
        <button type="button" aria-pressed={revealed} onClick={() => setRevealed((v) => !v)} className={GHOST}>
          {revealed ? "Hide" : "Show"}
        </button>
        <button type="button" onClick={copySecret} disabled={!secret} className={GHOST}>
          Copy
        </button>
        <button
          onClick={rotate}
          disabled={rotating}
          className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-bold text-red-400 duration-200 hover:border-red-500/60 hover:text-red-300 disabled:opacity-50"
        >
          {rotating ? "Rotating..." : "Rotate"}
        </button>
      </div>

      <div className="mt-6">
        <button type="button" onClick={sendTest} disabled={testing} className={GHOST}>
          {testing ? "Sending..." : "Send test event"}
        </button>
      </div>
    </section>
  );
}
