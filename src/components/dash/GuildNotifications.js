"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ToastContext";
import { Button, Field, Switch, inputClass } from "@/components/ui/controls";
import { Panel } from "@/components/dash/ui";
import { discordWebhookUrl } from "@/lib/discord-webhook";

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

export default function GuildNotifications({ guildId, notifyOnSale, webhookUrl, notifications }) {
  const [enabled, setEnabled] = useState(notifyOnSale);
  const [savedUrl, setSavedUrl] = useState(webhookUrl || "");
  const [url, setUrl] = useState(webhookUrl || "");
  const [savedEvents, setSavedEvents] = useState({ ...DEFAULT_EVENTS, ...(notifications || {}) });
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
        toast("Could not save", data.message || "Try again in a moment.", { type: "error" });
      } else {
        saved = true;
        if (successMsg) toast(successMsg);
        router.refresh();
      }
    } catch {
      toast("Could not save", "Check your connection and try again.", { type: "error" });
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

  const urlError = url.trim() && !discordWebhookUrl(url) ? "That is not a Discord webhook URL" : null;
  const urlDirty = url.trim() !== savedUrl;
  const eventsDirty = EVENTS.some((event) => Boolean(events[event.key]) !== Boolean(savedEvents[event.key]));
  const dirty = urlDirty || eventsDirty;

  const save = async () => {
    if (urlError || !dirty) return;
    if (await patch({ webhookUrl: url, notifications: events }, "Notifications saved")) {
      const next = url.trim() ? discordWebhookUrl(url) : "";
      setSavedUrl(next);
      setUrl(next);
      setSavedEvents(events);
    }
  };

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
    <Panel
      id="guild-notifications"
      label="NOTIFICATIONS"
      title="Alerts in your Discord"
      description="Post a message to a channel of your choice when something happens in your shop."
      actions={<Switch on={enabled} onChange={toggleMaster} disabled={busy} label="Sale alerts" />}
    >
      <p className="mt-3 text-xs font-medium text-white/45" aria-live="polite">
        {enabled ? "On. The events you pick below are posted to your channel." : "Off. Nothing is posted."}
      </p>

      <Field
        className="mt-6"
        label="Discord webhook URL"
        error={urlError}
        hint="In Discord: Server Settings, Integrations, Webhooks, New Webhook, then Copy Webhook URL."
      >
        {({ id, invalid, describedBy }) => (
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id={id}
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://discord.com/api/webhooks/..."
              autoComplete="off"
              inputMode="url"
              spellCheck={false}
              aria-invalid={invalid || undefined}
              aria-describedby={describedBy}
              className={`${inputClass} sm:flex-1`}
            />
            <Button
              onClick={sendTest}
              busy={testing}
              disabled={busy || urlDirty || !savedUrl}
              title={urlDirty ? "Save the new URL first" : undefined}
              className="shrink-0"
            >
              {testing ? "Sending" : "Send test"}
            </Button>
          </div>
        )}
      </Field>

      <fieldset className={`mt-6 border-t border-white/5 pt-6 transition-opacity duration-200 ${enabled ? "" : "opacity-45"}`} disabled={!enabled}>
        <legend className="sr-only">Notify me about</legend>
        <p aria-hidden="true" className="font-mono text-[10px] tracking-[0.25em] text-white/40">NOTIFY ME ABOUT</p>
        <ul className="mt-4 divide-y divide-white/5 rounded-xl border border-white/10">
          {EVENTS.map((event) => (
            <li key={event.key} className="flex items-center justify-between gap-4 px-4 py-3.5">
              <div className="min-w-0">
                <p id={`event-${event.key}`} className="text-sm font-bold text-white">
                  {event.label}
                </p>
                <p className="mt-0.5 text-xs font-medium text-white/45">{event.desc}</p>
              </div>
              <Switch
                size="sm"
                on={Boolean(events[event.key])}
                onChange={() => toggleEvent(event.key)}
                disabled={!enabled}
                aria-labelledby={`event-${event.key}`}
              />
            </li>
          ))}
        </ul>
      </fieldset>

      <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-white/5 pt-5">
        <Button variant="primary" onClick={save} busy={busy} disabled={!dirty || Boolean(urlError)}>
          {busy ? "Saving" : "Save notifications"}
        </Button>
        {dirty && !busy && (
          <Button
            variant="ghost"
            onClick={() => {
              setUrl(savedUrl);
              setEvents(savedEvents);
            }}
          >
            Undo
          </Button>
        )}
      </div>
    </Panel>
  );
}
