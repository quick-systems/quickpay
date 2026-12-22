"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ToastContext";
import { Button, Field, Switch, inputClass } from "@/components/ui/controls";
import { Panel } from "@/components/dash/ui";
import { discordWebhookUrl } from "@/lib/discord-webhook";
import { msg } from "@/lib/i18n";
import { useT } from "@/components/i18n/I18nProvider";

const EVENTS = [
  { key: "paymentSuccess", label: msg("New sale"), desc: msg("A payment went through.") },
  { key: "paymentFailed", label: msg("Failed payment"), desc: msg("A delayed payment such as a bank debit failed, or a paid order is out of codes or over the buyer limit.") },
  { key: "checkoutStarted", label: msg("Checkout started"), desc: msg("A customer opened checkout.") },
  { key: "refund", label: msg("Refund issued"), desc: msg("You refunded a payment.") },
  { key: "disputes", label: msg("Disputes"), desc: msg("A buyer disputed a payment, or a dispute closed.") },
  // Automations (Pro and Network): turning one on needs the plan, one already on keeps posting.
  { key: "lowStock", label: msg("Running low on codes"), desc: msg("A product that delivers codes has 5 or fewer left. Posted once until you add more."), pro: true },
  { key: "milestones", label: msg("Sales milestones"), desc: msg("Every 100 sales on this server. Each milestone is posted once."), pro: true },
];

const DEFAULT_EVENTS = {
  paymentSuccess: true,
  paymentFailed: false,
  checkoutStarted: false,
  refund: false,
  disputes: true,
  lowStock: false,
  milestones: false,
};

export default function GuildNotifications({ guildId, notifyOnSale, webhookUrl, notifications, automations = false }) {
  const t = useT();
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
        toast(t("Could not save"), t.api(data.message, "Try again in a moment."), { type: "error" });
      } else {
        saved = true;
        if (successMsg) toast(successMsg);
        router.refresh();
      }
    } catch {
      toast(t("Could not save"), t("Check your connection and try again."), { type: "error" });
    }
    setBusy(false);
    return saved;
  };

  const toggleMaster = async () => {
    const next = !enabled;
    setEnabled(next);
    if (!(await patch({ notifyOnSale: next }, next ? t("Sale alerts on") : t("Sale alerts off")))) setEnabled(!next);
  };

  const toggleEvent = (key) => {
    setEvents((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const urlError = url.trim() && !discordWebhookUrl(url) ? t("That is not a Discord webhook URL") : null;
  const urlDirty = url.trim() !== savedUrl;
  const eventsDirty = EVENTS.some((event) => Boolean(events[event.key]) !== Boolean(savedEvents[event.key]));
  const dirty = urlDirty || eventsDirty;

  const save = async () => {
    if (urlError || !dirty) return;
    if (await patch({ webhookUrl: url, notifications: events }, t("Notifications saved"))) {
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
      if (data.error) toast(t("Test failed"), t.api(data.message), { type: "error" });
      else toast(t("Test message sent"), t("Check your Discord channel."), { type: "success" });
    } catch {
      toast(t("Test failed"), t("Could not send a test message."), { type: "error" });
    }
    setTesting(false);
  };

  return (
    <Panel
      id="guild-notifications"
      label={t("NOTIFICATIONS")}
      title={t("Alerts in your Discord")}
      description={t("Post a message to a channel of your choice when something happens in your shop.")}
      actions={<Switch on={enabled} onChange={toggleMaster} disabled={busy} label={t("Sale alerts")} />}
    >
      <p className="mt-3 text-xs font-medium text-white/45" aria-live="polite">
        {enabled ? t("On. The events you pick below are posted to your channel.") : t("Off. Nothing is posted.")}
      </p>

      <Field
        className="mt-6"
        label={t("Discord webhook URL")}
        error={urlError}
        hint={t("In Discord: Server Settings, Integrations, Webhooks, New Webhook, then Copy Webhook URL.")}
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
              title={urlDirty ? t("Save the new URL first") : undefined}
              className="shrink-0"
            >
              {testing ? t("Sending") : t("Send test")}
            </Button>
          </div>
        )}
      </Field>

      <fieldset className={`mt-6 border-t border-white/5 pt-6 transition-opacity duration-200 ${enabled ? "" : "opacity-45"}`} disabled={!enabled}>
        <legend className="sr-only">{t("Notify me about")}</legend>
        <p aria-hidden="true" className="qp-label text-white/45">{t("NOTIFY ME ABOUT")}</p>
        <ul className="mt-4 divide-y divide-white/5 rounded-qp-control border border-qp-line">
          {EVENTS.map((event) => (
            <li key={event.key} className="flex items-center justify-between gap-4 px-4 py-3.5">
              <div className="min-w-0">
                <p id={`event-${event.key}`} className="text-sm font-semibold text-white">
                  {t(event.label)}
                </p>
                <p className="mt-0.5 text-xs font-medium text-white/45">{t(event.desc)}</p>
                {event.pro && !automations && !savedEvents[event.key] && <p className="mt-0.5 text-xs font-semibold text-qp-accent-text">{t("Pro and Network")}</p>}
              </div>
              <Switch
                size="sm"
                on={Boolean(events[event.key])}
                onChange={() => toggleEvent(event.key)}
                disabled={!enabled || (event.pro && !automations && !savedEvents[event.key])}
                aria-labelledby={`event-${event.key}`}
              />
            </li>
          ))}
        </ul>
      </fieldset>

      <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-white/5 pt-5">
        <Button variant="primary" onClick={save} busy={busy} disabled={!dirty || Boolean(urlError)}>
          {busy ? t("Saving") : t("Save notifications")}
        </Button>
        {dirty && !busy && (
          <Button
            variant="ghost"
            onClick={() => {
              setUrl(savedUrl);
              setEvents(savedEvents);
            }}
          >
            {t("Undo")}
          </Button>
        )}
      </div>
    </Panel>
  );
}
