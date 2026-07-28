"use client";

import { useState } from "react";
import { useToast } from "@/components/ToastContext";

const INPUT =
  "w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm font-medium text-white outline-none duration-200 placeholder:text-white/25 focus:border-[#b66dff]/40";
const GHOST =
  "rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm font-bold text-white/80 duration-200 hover:border-[#b66dff]/40 hover:text-white disabled:opacity-50";

export default function WebsiteWebhook({ websiteId, initialUrl, secret: initialSecret }) {
  const { toast } = useToast();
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
      if (data.error) toast("Couldn't save", data.message || "Please try again.", { type: "error" });
      else toast("Saved", url ? "Payments will be posted to your endpoint." : "Webhook disabled.", { type: "success" });
    } catch {
      toast("Couldn't save", "Please try again.", { type: "error" });
    }
    setSavingUrl(false);
  };

  const rotate = async () => {
    setRotating(true);
    try {
      const res = await fetch(`/api/websites/${websiteId}/webhook/rotate`, { method: "POST" });
      const data = await res.json();
      if (data.error || !data.secret) {
        toast("Couldn't rotate", data.message || "Please try again.", { type: "error" });
      } else {
        setSecret(data.secret);
        setRevealed(true);
        toast("Secret rotated", "Update it wherever you verify signatures.", { type: "success" });
      }
    } catch {
      toast("Couldn't rotate", "Please try again.", { type: "error" });
    }
    setRotating(false);
  };

  const sendTest = async () => {
    setTesting(true);
    try {
      const res = await fetch(`/api/websites/${websiteId}/webhook/test`, { method: "POST" });
      const data = await res.json();
      if (data.error) toast("Test failed", data.message || "Please try again.", { type: "error" });
      else toast("Test delivered", `Your endpoint responded ${data.status}.`, { type: "success" });
    } catch {
      toast("Test failed", "Please try again.", { type: "error" });
    }
    setTesting(false);
  };

  const copySecret = () => {
    navigator.clipboard.writeText(secret);
    toast("Copied", "Signing secret copied to your clipboard.");
  };

  return (
    <div className="rounded-2xl border border-white/10 bg-[#0d0a12] p-8">
      <p className="font-mono text-[10px] tracking-[0.3em] text-white/30">PAYMENT WEBHOOK</p>
      <h2 className="mt-3 text-xl font-bold text-white">Receive payment data on your server</h2>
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
          className="shrink-0 rounded-xl bg-[#611aa8] px-6 py-3 text-sm font-bold text-white duration-200 hover:bg-[#7a2bcc] disabled:opacity-50"
        >
          {savingUrl ? "Saving..." : "Save"}
        </button>
      </div>

      <label className="mt-6 block text-sm font-bold text-white">Signing secret</label>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-xl border border-white/10 bg-white/5 px-4 py-3 font-mono text-xs text-white/70">
          {revealed ? secret : masked || "-"}
        </code>
        <button onClick={() => setRevealed((v) => !v)} className={GHOST}>
          {revealed ? "Hide" : "Show"}
        </button>
        <button onClick={copySecret} className={GHOST}>
          Copy
        </button>
        <button
          onClick={rotate}
          disabled={rotating}
          className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-bold text-red-400 duration-200 hover:border-red-500/60 hover:text-red-300 disabled:opacity-50"
        >
          {rotating ? "..." : "Rotate"}
        </button>
      </div>

      <div className="mt-6">
        <button onClick={sendTest} disabled={testing} className={GHOST}>
          {testing ? "Sending..." : "Send test event"}
        </button>
      </div>
    </div>
  );
}
