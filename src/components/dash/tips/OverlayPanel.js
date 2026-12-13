"use client";

import Link from "next/link";
import { useState } from "react";

import { Button, CopyButton, Field, inputClass } from "@/components/ui/controls";
import { Panel } from "@/components/dash/ui";
import { labelClass, segmentClass, segmentGroupClass, textLinkClass } from "@/components/ui/styles";
import { usePopup } from "@/components/PopupContext";
import { useToast } from "@/components/ToastContext";
import OverlayPreview from "@/components/dash/tips/OverlayPreview";
import { LOCALES } from "@/lib/locales";

const ACCENTS = [
  ["b66dff", "Violet"],
  ["2dd4a7", "Mint"],
  ["38bdf8", "Sky"],
  ["f472b6", "Pink"],
  ["fbbf24", "Amber"],
];
const DURATIONS = [5, 8, 12, 20];

async function post(url, body, method = "POST") {
  const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({ error: true }));
  if (data.error) throw new Error(data.message || "Something went wrong. Try again.");
  return data;
}

function AlertOverlay({ origin, initialToken, currency }) {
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
      await post("/api/tips/settings", { action: "test" });
      toast("Test alert sent", "It plays in your OBS browser source within a few seconds.", { type: "success" });
    } catch (error) {
      toast("Could not send a test alert", error.message, { type: "error" });
    }
    setTesting(false);
  };

  const regenerate = () =>
    confirm({
      title: "Replace the alert link?",
      description: "The current link stops working within a minute. Paste the new one into your OBS browser source afterwards.",
      confirmText: "Replace link",
      cancelText: "Keep it",
      onConfirm: async () => {
        const data = await post("/api/tips/settings", { action: "regenerate" });
        setToken(data.settings.alertToken);
        toast("Link replaced", "Copy the new link into OBS.", { type: "success" });
      },
    });

  return (
    <Panel
      id="tip-alerts"
      label="TIP ALERTS"
      title="New tip alert for OBS"
      description="Shows the supporter's name, amount and message with a short animation, one tip at a time. The background stays transparent."
      actions={
        <>
          <Button size="sm" onClick={test} busy={testing}>
            Send test alert
          </Button>
          <Button size="sm" variant="ghost" onClick={regenerate}>
            Replace link
          </Button>
        </>
      }
    >
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex items-center justify-between gap-3">
              <p className={labelClass}>BROWSER SOURCE URL</p>
              <CopyButton value={url} label="Copy the alert link" />
            </div>
            <p className="min-w-0 break-all rounded-lg border border-white/10 bg-black/40 px-3 py-2.5 font-mono text-xs leading-relaxed text-white/65">{url}</p>
            <p className="text-xs font-medium text-white/40">Secret link. Keep it out of screenshots, and replace it if it leaks. Suggested size 800 x 400.</p>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Language">
              {({ id }) => (
                <select id={id} value={lang} onChange={(event) => setLang(event.target.value)} className={`${inputClass} cursor-pointer [&>option]:bg-[#0d0d0f]`}>
                  {LOCALES.map((locale) => (
                    <option key={locale.code} value={locale.code}>
                      {locale.label}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <div className="flex min-w-0 flex-col gap-1.5">
              <p className="text-sm font-bold text-white">On screen for</p>
              <div role="radiogroup" aria-label="On screen for" className={segmentGroupClass}>
                {DURATIONS.map((seconds) => (
                  <button key={seconds} type="button" role="radio" aria-checked={duration === seconds} onClick={() => setDuration(seconds)} className={`flex-1 ${segmentClass(duration === seconds)}`}>
                    {seconds}s
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <p className="text-sm font-bold text-white">Accent</p>
            <div role="radiogroup" aria-label="Accent colour" className="flex flex-wrap gap-2">
              {ACCENTS.map(([hex, name]) => (
                <button
                  key={hex}
                  type="button"
                  role="radio"
                  aria-checked={accent === hex}
                  aria-label={name}
                  title={name}
                  onClick={() => setAccent(hex)}
                  className={`h-8 w-8 cursor-pointer rounded-full border-2 outline-none transition-transform duration-200 hover:scale-110 focus-visible:ring-2 focus-visible:ring-[#b66dff]/60 motion-reduce:hover:scale-100 ${
                    accent === hex ? "border-white" : "border-transparent"
                  }`}
                  style={{ background: `#${hex}` }}
                />
              ))}
            </div>
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <p className={labelClass}>PREVIEW</p>
          <OverlayPreview key={preview} src={preview} width={800} height={400} title="Preview of the tip alert" />
          <p className="text-xs font-medium text-white/40">A sample tip on loop. Real alerts play only when someone tips.</p>
        </div>
      </div>
    </Panel>
  );
}

function Announcements({ initialWebhookUrl }) {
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
      const data = await post("/api/tips/settings", { announceWebhookUrl: value.trim() }, "PATCH");
      setSaved(data.settings.announceWebhookUrl ?? "");
      setValue(data.settings.announceWebhookUrl ?? "");
      toast(data.settings.announceWebhookUrl ? "Announcements on" : "Announcements off", data.settings.announceWebhookUrl ? "New tips are posted to that channel." : "New tips are no longer posted.", {
        type: "success",
      });
    } catch (failure) {
      setError(failure.message);
    }
    setBusy(null);
  };

  const test = async () => {
    setBusy("test");
    try {
      await post("/api/tips/settings", { action: "announce-test" });
      toast("Test sent", "Check the channel in Discord.", { type: "success" });
    } catch (failure) {
      toast("Could not send the test", failure.message, { type: "error" });
    }
    setBusy(null);
  };

  return (
    <Panel
      id="tip-announcements"
      label="DISCORD"
      title="Announce new tips in a channel"
      description="Optional. Each paid tip is posted with the name, amount and message. Blocked words are masked and links are never allowed."
    >
      <form onSubmit={save} noValidate className="mt-6 flex flex-col gap-3">
        <Field
          label="Channel webhook URL"
          optional
          error={error}
          hint="In Discord: Channel settings, Integrations, Webhooks, New Webhook, then Copy Webhook URL. Leave empty to turn announcements off."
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
            Send test
          </Button>
          <Button type="submit" variant="primary" busy={busy === "save"} disabled={value.trim() === saved}>
            Save
          </Button>
        </div>
      </form>
    </Panel>
  );
}

export default function OverlayPanel({ origin, initialToken, initialWebhookUrl, currency }) {
  return (
    <div className="flex flex-col gap-6">
      <AlertOverlay origin={origin} initialToken={initialToken} currency={currency} />
      <Panel id="obs-steps" label="SETUP" title="Add an overlay to OBS">
        <ol className="mt-4 flex list-decimal flex-col gap-2 pl-5 text-sm font-medium text-white/65 marker:font-mono marker:text-[#b66dff]">
          <li>Copy the link above, or a goal&apos;s OBS link from the Goals tab.</li>
          <li>In OBS, add a source to your scene: Sources, +, Browser.</li>
          <li>Paste the link as the URL and set the size: 800 x 400 for alerts, 1200 x 160 for a goal bar. Leave the custom CSS as it is.</li>
          <li>Press Send test alert here. The alert plays within a few seconds; move or scale the source until it sits where you want it.</li>
        </ol>
        <p className="mt-4 text-xs font-medium text-white/40">
          Streamlabs Desktop and other tools that take a browser source work the same way.{" "}
          <Link href="/docs#stream-overlays" className={textLinkClass}>
            Overlay guide
          </Link>
        </p>
      </Panel>
      <Announcements initialWebhookUrl={initialWebhookUrl} />
    </div>
  );
}
