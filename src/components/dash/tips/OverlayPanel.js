"use client";

import Link from "next/link";
import { useState } from "react";

import { Button, CopyButton, Field, inputClass } from "@/components/ui/controls";
import { Panel } from "@/components/dash/ui";
import { labelClass, segmentClass, segmentGroupClass, textLinkClass } from "@/components/ui/styles";
import { usePopup } from "@/components/PopupContext";
import { useToast } from "@/components/ToastContext";
import OverlayPreview from "@/components/dash/tips/OverlayPreview";
import { useT } from "@/components/i18n/I18nProvider";
import { msg } from "@/lib/i18n";
import { LOCALES } from "@/lib/locales";

const ACCENTS = [
  ["b66dff", msg("Violet")],
  ["2dd4a7", msg("Mint")],
  ["38bdf8", msg("Sky")],
  ["f472b6", msg("Pink")],
  ["fbbf24", msg("Amber")],
];
const DURATIONS = [5, 8, 12, 20];

async function post(t, url, body, method = "POST") {
  const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({ error: true }));
  if (data.error) throw new Error(t.api(data.message, "Something went wrong. Try again."));
  return data;
}

function AlertOverlay({ origin, initialToken, currency }) {
  const t = useT();
  const { confirm } = usePopup();
  const { toast } = useToast();
  const [token, setToken] = useState(initialToken);
  const [lang, setLang] = useState("en");
  const [accent, setAccent] = useState("b66dff");
  const [duration, setDuration] = useState(8);
  const [testing, setTesting] = useState(false);

  const params = new URLSearchParams();
  if (lang !== "en") params.set("lang", lang);
  if (accent !== "b66dff") params.set("accent", accent);
  if (duration !== 8) params.set("duration", String(duration));
  const query = params.toString();
  const url = `${origin}/overlay/alerts/${token}${query ? `?${query}` : ""}`;
  const previewParams = new URLSearchParams(params);
  previewParams.set("preview", "1");
  previewParams.set("currency", currency);
  const preview = `/overlay/alerts/${token}?${previewParams.toString()}`;

  const test = async () => {
    setTesting(true);
    try {
      await post(t, "/api/tips/settings", { action: "test" });
      toast(t("Test alert sent"), t("It plays in your OBS browser source within a few seconds."), { type: "success" });
    } catch (error) {
      toast(t("Could not send a test alert"), error.message, { type: "error" });
    }
    setTesting(false);
  };

  const regenerate = () =>
    confirm({
      title: t("Replace the alert link?"),
      description: t("The current link stops working within a minute. Paste the new one into your OBS browser source afterwards."),
      confirmText: t("Replace link"),
      cancelText: t("Keep it"),
      onConfirm: async () => {
        const data = await post(t, "/api/tips/settings", { action: "regenerate" });
        setToken(data.settings.alertToken);
        toast(t("Link replaced"), t("Copy the new link into OBS."), { type: "success" });
      },
    });

  return (
    <Panel
      id="tip-alerts"
      label={t("TIP ALERTS")}
      title={t("New tip alert for OBS")}
      description={t("Shows the supporter's name, amount and message with a short animation, one tip at a time. The background stays transparent.")}
      actions={
        <>
          <Button size="sm" onClick={test} busy={testing}>
            {t("Send test alert")}
          </Button>
          <Button size="sm" variant="ghost" onClick={regenerate}>
            {t("Replace link")}
          </Button>
        </>
      }
    >
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex items-center justify-between gap-3">
              <p className={labelClass}>{t("BROWSER SOURCE URL")}</p>
              <CopyButton value={url} label={t("Copy the alert link")} />
            </div>
            <p className="min-w-0 break-all rounded-qp-small border border-qp-line bg-black/40 px-3 py-2.5 font-mono text-xs leading-relaxed text-white/65">{url}</p>
            <p className="text-xs font-medium text-white/40">{t("Secret link. Keep it out of screenshots, and replace it if it leaks. Suggested size 800 x 400.")}</p>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t("Language")}>
              {({ id }) => (
                <select id={id} value={lang} onChange={(event) => setLang(event.target.value)} className={`${inputClass} cursor-pointer [&>option]:bg-qp-surface`}>
                  {LOCALES.map((locale) => (
                    <option key={locale.code} value={locale.code}>
                      {locale.label}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <div className="flex min-w-0 flex-col gap-1.5">
              <p className="text-sm font-semibold text-white">{t("On screen for")}</p>
              <div role="radiogroup" aria-label={t("On screen for")} className={segmentGroupClass}>
                {DURATIONS.map((seconds) => (
                  <button key={seconds} type="button" role="radio" aria-checked={duration === seconds} onClick={() => setDuration(seconds)} className={`flex-1 ${segmentClass(duration === seconds)}`}>
                    {t("{seconds}s", { seconds })}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <p className="text-sm font-semibold text-white">{t("Accent")}</p>
            <div role="radiogroup" aria-label={t("Accent colour")} className="flex flex-wrap gap-2">
              {ACCENTS.map(([hex, name]) => (
                <button
                  key={hex}
                  type="button"
                  role="radio"
                  aria-checked={accent === hex}
                  aria-label={t(name)}
                  title={t(name)}
                  onClick={() => setAccent(hex)}
                  className={`h-8 w-8 cursor-pointer rounded-full border-2 outline-none transition-transform duration-200 hover:scale-110 focus-visible:ring-2 focus-visible:ring-qp-accent/60 motion-reduce:hover:scale-100 ${
                    accent === hex ? "border-white" : "border-transparent"
                  }`}
                  style={{ background: `#${hex}` }}
                />
              ))}
            </div>
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <p className={labelClass}>{t("PREVIEW")}</p>
          <OverlayPreview key={preview} src={preview} width={800} height={400} title={t("Preview of the tip alert")} />
          <p className="text-xs font-medium text-white/40">{t("A sample tip on loop. Real alerts play only when someone tips.")}</p>
        </div>
      </div>
    </Panel>
  );
}

function Announcements({ initialWebhookUrl }) {
  const t = useT();
  const { toast } = useToast();
  const [value, setValue] = useState(initialWebhookUrl);
  const [saved, setSaved] = useState(initialWebhookUrl);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);

  const save = async (event) => {
    event?.preventDefault();
    setBusy("save");
    setError(null);
    try {
      const data = await post(t, "/api/tips/settings", { announceWebhookUrl: value.trim() }, "PATCH");
      setSaved(data.settings.announceWebhookUrl ?? "");
      setValue(data.settings.announceWebhookUrl ?? "");
      toast(
        data.settings.announceWebhookUrl ? t("Announcements on") : t("Announcements off"),
        data.settings.announceWebhookUrl ? t("New tips are posted to that channel.") : t("New tips are no longer posted."),
        { type: "success" }
      );
    } catch (failure) {
      setError(failure.message);
    }
    setBusy(null);
  };

  const test = async () => {
    setBusy("test");
    try {
      await post(t, "/api/tips/settings", { action: "announce-test" });
      toast(t("Test sent"), t("Check the channel in Discord."), { type: "success" });
    } catch (failure) {
      toast(t("Could not send the test"), failure.message, { type: "error" });
    }
    setBusy(null);
  };

  return (
    <Panel
      id="tip-announcements"
      label="DISCORD"
      title={t("Announce new tips in a channel")}
      description={t("Optional. Each paid tip is posted with the name, amount and message. Blocked words are masked and links are never allowed.")}
    >
      <form onSubmit={save} noValidate className="mt-6 flex flex-col gap-3">
        <Field
          label={t("Channel webhook URL")}
          optional
          error={error}
          hint={t("In Discord: Channel settings, Integrations, Webhooks, New Webhook, then Copy Webhook URL. Leave empty to turn announcements off.")}
        >
          {({ id, invalid, describedBy }) => (
            <input
              id={id}
              value={value}
              onChange={(event) => {
                setValue(event.target.value);
                setError(null);
              }}
              placeholder="https://discord.com/api/webhooks/..."
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={invalid || undefined}
              aria-describedby={describedBy}
              className={`${inputClass} font-mono text-xs`}
            />
          )}
        </Field>
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={test} busy={busy === "test"} disabled={!saved || value.trim() !== saved}>
            {t("Send test")}
          </Button>
          <Button type="submit" variant="primary" busy={busy === "save"} disabled={value.trim() === saved}>
            {t("Save")}
          </Button>
        </div>
      </form>
    </Panel>
  );
}

export default function OverlayPanel({ origin, initialToken, initialWebhookUrl, currency }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-6">
      <AlertOverlay origin={origin} initialToken={initialToken} currency={currency} />
      <Panel id="obs-steps" label={t("SETUP")} title={t("Add an overlay to OBS")}>
        <ol className="mt-4 flex list-decimal flex-col gap-2 pl-5 text-sm font-medium text-white/65 marker:font-mono marker:text-qp-accent">
          <li>{t("Copy the link above, or a goal's OBS link from the Goals tab.")}</li>
          <li>{t("In OBS, add a source to your scene: Sources, +, Browser.")}</li>
          <li>{t("Paste the link as the URL and set the size: 800 x 400 for alerts, 1200 x 160 for a goal bar. Leave the custom CSS as it is.")}</li>
          <li>{t("Press Send test alert here. The alert plays within a few seconds; move or scale the source until it sits where you want it.")}</li>
        </ol>
        <p className="mt-4 text-xs font-medium text-white/40">
          {t("Streamlabs Desktop and other tools that take a browser source work the same way.")}{" "}
          <Link href="/docs#stream-overlays" className={textLinkClass}>
            {t("Overlay guide")}
          </Link>
        </p>
      </Panel>
      <Announcements initialWebhookUrl={initialWebhookUrl} />
    </div>
  );
}
