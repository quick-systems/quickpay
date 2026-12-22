"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { useToast } from "@/components/ToastContext";
import { Button, Field, Switch, inputClass } from "@/components/ui/controls";
import { Panel } from "@/components/dash/ui";
import PlanNote from "@/components/dash/PlanNote";
import { discordWebhookUrl } from "@/lib/discord-webhook";
import { msg } from "@/lib/i18n";
import { useT } from "@/components/i18n/I18nProvider";

const EVENTS = [
  { key: "sale", label: msg("New sale"), desc: msg("The product, the amount and an anonymous buyer label. Never an email.") },
  { key: "refund", label: msg("Refund issued"), desc: msg("You refunded a payment.") },
  { key: "disputeOpened", label: msg("Dispute opened"), desc: msg("A buyer disputed a payment.") },
  { key: "disputeClosed", label: msg("Dispute closed"), desc: msg("A dispute was won or lost.") },
  { key: "milestones", label: msg("Sales milestones"), desc: msg("Every 100 sales on this website. Each milestone is posted once.") },
  { key: "subscriptions", label: msg("Subscription renewals"), desc: msg("A subscription renewed, or a renewal failed.") },
];

// Opt-in posts about this website to the seller's own Discord channel (automations, Pro and Network). Every event
// starts off. A seller without the plan keeps what they already turned on, and can turn things off at any time.
export default function WebsiteNotifications({ websiteId, initial, allowed = false }) {
  const t = useT();
  const router = useRouter();
  const { toast } = useToast();
  const [saved, setSaved] = useState(initial);
  const [url, setUrl] = useState(initial.webhookUrl ?? "");
  const [events, setEvents] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);

  const urlError = url.trim() && !discordWebhookUrl(url) ? t("That is not a Discord webhook URL") : null;
  const urlDirty = url.trim() !== (saved.webhookUrl ?? "");
  const dirty = urlDirty || EVENTS.some((event) => Boolean(events[event.key]) !== Boolean(saved[event.key]));
  const locked = (key) => !allowed && !saved[key];

  const save = async () => {
    if (urlError || !dirty || busy) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/websites/${websiteId}/notifications`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(urlDirty ? { webhookUrl: url.trim() } : {}),
          notifications: Object.fromEntries(EVENTS.map((event) => [event.key, Boolean(events[event.key])])),
        }),
      });
      const body = await response.json().catch(() => ({ error: true }));
      if (body.error) toast(t("Could not save"), t.api(body.message, "Try again in a moment."), { type: "error" });
      else {
        setSaved(body.notifications);
        setEvents(body.notifications);
        setUrl(body.notifications.webhookUrl ?? "");
        toast(t("Notifications saved"));
        router.refresh();
      }
    } catch {
      toast(t("Could not save"), t("Check your connection and try again."), { type: "error" });
    }
    setBusy(false);
  };

  const sendTest = async () => {
    setTesting(true);
    try {
      const response = await fetch(`/api/websites/${websiteId}/notifications/test`, { method: "POST" });
      const body = await response.json().catch(() => ({ error: true }));
      if (body.error) toast(t("Test failed"), t.api(body.message), { type: "error" });
      else toast(t("Test message sent"), t("Check your Discord channel."), { type: "success" });
    } catch {
      toast(t("Test failed"), t("Could not send a test message."), { type: "error" });
    }
    setTesting(false);
  };

  return (
    <Panel
      id="website-notifications"
      label={t("NOTIFICATIONS")}
      title={t("Posts in your Discord channel")}
      description={t("Sales, refunds, disputes and milestones of this website, posted to a channel you choose. Posts never include a buyer's email or Discord account, and bursts are grouped so the channel is not flooded.")}
    >
      {!allowed && <PlanNote className="mt-4">{t("Website notifications come with the Pro and Network plans. Anything you already turned on keeps posting.")}</PlanNote>}
      <Field className="mt-6" label={t("Discord webhook URL")} error={urlError} hint={t("In Discord: Server Settings, Integrations, Webhooks, New Webhook, then Copy Webhook URL.")}>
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
              disabled={!allowed && !saved.webhookUrl}
              aria-invalid={invalid || undefined}
              aria-describedby={describedBy}
              className={`${inputClass} sm:flex-1`}
            />
            <Button onClick={sendTest} busy={testing} disabled={busy || urlDirty || !saved.webhookUrl} className="shrink-0">
              {testing ? t("Sending") : t("Send test")}
            </Button>
          </div>
        )}
      </Field>
      <ul className="mt-6 divide-y divide-white/5 rounded-qp-control border border-qp-line">
        {EVENTS.map((event) => (
          <li key={event.key} className="flex items-center justify-between gap-4 px-4 py-3.5">
            <div className="min-w-0">
              <p id={`site-event-${event.key}`} className="text-sm font-semibold text-white">
                {t(event.label)}
              </p>
              <p className="mt-0.5 text-xs font-medium text-white/45">{t(event.desc)}</p>
            </div>
            <Switch
              size="sm"
              on={Boolean(events[event.key])}
              onChange={() => setEvents((value) => ({ ...value, [event.key]: !value[event.key] }))}
              disabled={busy || (locked(event.key) && !events[event.key])}
              aria-labelledby={`site-event-${event.key}`}
            />
          </li>
        ))}
      </ul>
      <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-white/5 pt-5">
        <Button variant="primary" onClick={save} busy={busy} disabled={!dirty || Boolean(urlError)}>
          {busy ? t("Saving") : t("Save notifications")}
        </Button>
      </div>
    </Panel>
  );
}
