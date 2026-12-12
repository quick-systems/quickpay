"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ToastContext";

const EVENTS = [
  { key: "paymentSuccess", label: "New sale", desc: "A payment went through." },
  { key: "paymentFailed", label: "Failed payment", desc: "A delayed payment such as a bank debit failed, or a paid order is out of codes or over the buyer limit." },
  { key: "checkoutStarted", label: "Checkout started", desc: "A customer opened checkout." },
  { key: "refund", label: "Refund issued", desc: "You refunded a payment." },
  { key: "disputes", label: "Disputes", desc: "A buyer disputed a payment, or a dispute closed." },
];

const DEFAULT_EVENTS = {
  paymentSuccess: true,
  paymentFailed: false,
  checkoutStarted: false,
  refund: false,
  disputes: true,
};

function Switch({ on, onClick, disabled }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      role="switch"
      aria-checked={on}
      className={`relative h-6 w-11 shrink-0 rounded-full duration-200 ${
        disabled ? "cursor-not-allowed opacity-40" : "cursor-pointer"
      } ${on ? "bg-[#611aa8]" : "bg-white/10"}`}
    >
      <span
        className={`absolute top-1 h-4 w-4 rounded-full bg-white duration-200 ${on ? "left-6" : "left-1"}`}
      />
    </button>
  );
}

export default function GuildNotifications({ guildId, notifyOnSale, webhookUrl, notifications }) {
  const [enabled, setEnabled] = useState(notifyOnSale);
  const [url, setUrl] = useState(webhookUrl || "");
  const [events, setEvents] = useState({ ...DEFAULT_EVENTS, ...(notifications || {}) });
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const { toast } = useToast();
  const router = useRouter();

  const patch = async (body, successMsg) => {
    setBusy(true);
    let saved = false;
    try {
      const response = await fetch(`/api/guilds/${guildId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (data.error) {
        toast("Couldn't save", data.message, { type: "error" });
      } else {
        saved = true;
        if (successMsg) toast(successMsg);
        router.refresh();
      }
    } catch {
      toast("Couldn't save", "Please try again.", { type: "error" });
    }
    setBusy(false);
    return saved;
  };

  const toggleMaster = async () => {
    const next = !enabled;
    setEnabled(next);
    if (!(await patch({ notifyOnSale: next }, next ? "Sale alerts on" : "Sale alerts off"))) setEnabled(!next);
  };

  const toggleEvent = (key) => {
    setEvents((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const save = () => patch({ webhookUrl: url, notifications: events }, "Notifications saved");

  const sendTest = async () => {
    setTesting(true);
    try {
      const response = await fetch(`/api/guilds/${guildId}/test`, { method: "POST" });
      const data = await response.json();
      if (data.error) toast("Test failed", data.message, { type: "error" });
      else toast("Test message sent", "Check your Discord channel.", { type: "success" });
    } catch {
      toast("Test failed", "Could not send a test message.", { type: "error" });
    }
    setTesting(false);
  };

  return (
    <div className="rounded-2xl border border-white/10 bg-[#0d0a12] p-8">
      <h2 className="text-xl font-bold text-white">Notifications</h2>
      <p className="mt-2 text-sm font-medium text-white/50">
        Post a message to a Discord channel when things happen in your shop.
      </p>

      <div
        className={`mt-6 flex w-full items-center justify-between gap-4 rounded-xl border border-white/10 bg-white/5 p-4 duration-200 ${busy ? "opacity-60" : ""}`}
      >
        <span>
          <span className="block font-bold text-white">Sale alerts</span>
          <span className="mt-1 block text-xs font-medium text-white/40">
            {enabled ? "On - events below are sent to your channel" : "Off - nothing is sent"}
          </span>
        </span>
        <Switch on={enabled} onClick={toggleMaster} disabled={busy} />
      </div>

      <div className="mt-4">
        <label htmlFor="webhook" className="text-sm font-bold text-white">
          Discord webhook URL
        </label>
        <p className="mt-1 text-xs font-medium text-white/40">
          Server Settings -&gt; Integrations -&gt; Webhooks -&gt; New Webhook -&gt; Copy URL.
        </p>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row">
          <input
            id="webhook"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://discord.com/api/webhooks/..."
            className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-medium text-white outline-none duration-200 placeholder:text-white/25 focus:border-[#b66dff]/40"
          />
          <button
            onClick={sendTest}
            disabled={testing || busy}
            className="shrink-0 cursor-pointer rounded-xl border border-white/10 bg-white/5 px-5 py-2.5 text-sm font-bold text-white/80 duration-200 hover:border-[#b66dff]/40 hover:text-white disabled:opacity-50"
          >
            {testing ? "Sending..." : "Send test"}
          </button>
        </div>
      </div>

      <div className={`mt-6 border-t border-white/5 pt-6 duration-200 ${enabled ? "" : "opacity-40"}`}>
        <p className="font-mono text-[10px] tracking-[0.3em] text-white/30">NOTIFY ME ABOUT</p>
        <div className="mt-4 grid gap-2">
          {EVENTS.map((event) => (
            <div
              key={event.key}
              className="flex items-center justify-between gap-4 rounded-xl border border-white/10 bg-white/5 p-4"
            >
              <div className="min-w-0">
                <p className="font-bold text-white">{event.label}</p>
                <p className="mt-0.5 text-xs font-medium text-white/40">{event.desc}</p>
              </div>
              <Switch on={events[event.key]} onClick={() => toggleEvent(event.key)} disabled={!enabled} />
            </div>
          ))}
        </div>
      </div>

      <div className="mt-6 flex items-center gap-4">
        <button
          onClick={save}
          disabled={busy}
          className="cursor-pointer rounded-xl bg-[#611aa8] px-6 py-2.5 text-sm font-bold text-white duration-200 hover:bg-[#7a2bcc] disabled:opacity-50"
        >
          {busy ? "Saving..." : "Save notifications"}
        </button>
      </div>
    </div>
  );
}
