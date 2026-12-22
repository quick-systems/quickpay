"use client";

import Link from "next/link";
import { useState } from "react";

import { Badge, Button, CopyButton, Field, Switch, inputClass } from "@/components/ui/controls";
import { Panel } from "@/components/dash/ui";
import { labelClass, segmentClass, segmentGroupClass, textLinkClass } from "@/components/ui/styles";
import ColorPicker from "@/components/ui/ColorPicker";
import { usePopup } from "@/components/PopupContext";
import { useToast } from "@/components/ToastContext";
import OverlayPreview from "@/components/dash/tips/OverlayPreview";
import { useT } from "@/components/i18n/I18nProvider";
import { msg } from "@/lib/i18n";
import { LOCALES } from "@/lib/locales";
import {
  BLOCKED_WORDS_MAX,
  DEFAULT_OVERLAY,
  OVERLAY_SOUNDS,
  PRESET_ACCENTS,
  SUPPORTERS_MAX,
  SUPPORTERS_MIN,
  TEMPLATE_MAX,
  TEMPLATE_PLACEHOLDERS,
  alertLook,
  displayTip,
  effectiveOverlay,
  supportersLook,
  topSupporters,
  usesProLook,
} from "@/lib/overlay-settings";
import { SOUNDS, playSound } from "@/lib/overlay-sound";

const ACCENT_NAMES = {
  "#b66dff": msg("Violet"),
  "#2dd4a7": msg("Mint"),
  "#38bdf8": msg("Sky"),
  "#f472b6": msg("Pink"),
  "#fbbf24": msg("Amber"),
};
const DURATIONS = [5, 8, 12, 20];
const POSITIONS = [
  ["top-left", msg("Top left")],
  ["top", msg("Top")],
  ["top-right", msg("Top right")],
  ["center", msg("Center")],
  ["bottom-left", msg("Bottom left")],
  ["bottom", msg("Bottom")],
  ["bottom-right", msg("Bottom right")],
];
const ALIGNS = [
  ["left", msg("Left")],
  ["center", msg("Center")],
  ["right", msg("Right")],
];
const SOUND_NAMES = { chime: msg("Chime"), coin: msg("Coin"), pop: msg("Pop"), bell: msg("Bell") };
const NAME_MODES = [
  ["full", msg("As typed")],
  ["first", msg("First word only")],
  ["anonymous", msg("Anonymous for all")],
];

// Sample supporters for the previews. Two of them typed the same name in a different case, so the top list shows
// how amounts are added up by the name on screen.
const SAMPLE_TIPS = [
  { name: "Alex Morgan", message: "Love the stream, keep it up!", amount: 25 },
  { name: "Mia", message: "First tip, hi chat", amount: 10 },
  { name: "alex morgan", message: null, amount: 15 },
  { name: null, message: null, amount: 3 },
  { name: "Kuba", message: null, amount: 5 },
];

async function post(t, url, body, method = "POST") {
  const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({ error: true }));
  if (data.error) throw new Error(t.api(data.message, "Something went wrong. Try again."));
  return data;
}

function overlayUrl(origin, kind, token, lang) {
  return `${origin}/overlay/${kind}/${token}${lang !== "en" ? `?lang=${lang}` : ""}`;
}

function LinkBox({ url, copyLabel, hint }) {
  const t = useT();
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <p className={labelClass}>{t("BROWSER SOURCE URL")}</p>
        <CopyButton value={url} label={copyLabel} />
      </div>
      <p className="min-w-0 break-all rounded-qp-small border border-qp-line bg-black/40 px-3 py-2.5 font-mono text-xs leading-relaxed text-white/65">{url}</p>
      <p className="text-xs font-medium text-white/40">{hint}</p>
    </div>
  );
}

// options are [key, label] pairs with the labels already translated.
function Segments({ label, options, value, onChange, disabled = false }) {
  return (
    <div role="radiogroup" aria-label={label} className={`${segmentGroupClass} flex-wrap`}>
      {options.map(([key, name]) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={value === key}
          disabled={disabled}
          onClick={() => onChange(key)}
          className={`flex-1 ${segmentClass(value === key)}`}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

function ProBadge({ pro }) {
  const t = useT();
  return pro ? null : <Badge tone="accent">{t("Pro and Network")}</Badge>;
}

function LanguageField({ value, onChange }) {
  const t = useT();
  return (
    <Field label={t("Language")}>
      {({ id }) => (
        <select id={id} value={value} onChange={(event) => onChange(event.target.value)} className={`${inputClass} cursor-pointer [&>option]:bg-qp-surface`}>
          {LOCALES.map((locale) => (
            <option key={locale.code} value={locale.code}>
              {locale.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

function useOverlayLink(kind, initialToken) {
  const t = useT();
  const { confirm } = usePopup();
  const { toast } = useToast();
  const [token, setToken] = useState(initialToken);
  const [testing, setTesting] = useState(false);
  const overlay = kind === "supporters" ? "supporters" : "alerts";

  const test = async () => {
    setTesting(true);
    try {
      await post(t, "/api/tips/settings", { action: "test", overlay });
      toast(t("Test event sent"), t("It shows in your OBS browser source within a few seconds."), { type: "success" });
    } catch (error) {
      toast(t("Could not send a test event"), error.message, { type: "error" });
    }
    setTesting(false);
  };

  const regenerate = () =>
    confirm({
      title: t("Replace this overlay link?"),
      description: t("The current link stops working within a minute. Paste the new one into your OBS browser source afterwards."),
      confirmText: t("Replace link"),
      cancelText: t("Keep it"),
      onConfirm: async () => {
        const data = await post(t, "/api/tips/settings", { action: "regenerate", overlay });
        setToken(overlay === "supporters" ? data.settings.supportersToken : data.settings.alertToken);
        toast(t("Link replaced"), t("Copy the new link into OBS."), { type: "success" });
      },
    });

  return { token, test, testing, regenerate };
}

function AlertOverlay({ origin, initialToken, currency, settings, set, plan }) {
  const t = useT();
  const { token, test, testing, regenerate } = useOverlayLink("alerts", initialToken);
  const [lang, setLang] = useState("en");
  const pro = plan.pro;
  const alerts = settings.alerts;
  const url = overlayUrl(origin, "alerts", token, lang);
  const preview = `/overlay/alerts/${token}?${new URLSearchParams({ ...(lang !== "en" ? { lang } : {}), preview: "1", currency }).toString()}`;
  const shown = effectiveOverlay(settings, pro);
  const sample = { ...displayTip({ ...SAMPLE_TIPS[0], currency }, shown.privacy), product: t("Tip jar") };

  const insert = (key) => {
    const next = `${alerts.template}${alerts.template && !alerts.template.endsWith(" ") ? " " : ""}{${key}}`;
    if ([...next].length <= TEMPLATE_MAX) set("alerts", { template: next });
  };

  const listen = () => {
    try {
      const Context = window.AudioContext || window.webkitAudioContext;
      const context = new Context();
      playSound(context, SOUNDS[alerts.soundName], alerts.volume);
      setTimeout(() => context.close(), 2000);
    } catch {
      // A browser without Web Audio simply plays nothing.
    }
  };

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
        <div className="flex min-w-0 flex-col gap-5">
          <LinkBox url={url} copyLabel={t("Copy the alert link")} hint={t("Secret link. Keep it out of screenshots, and replace it if it leaks. Suggested size 800 x 400.")} />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <LanguageField value={lang} onChange={setLang} />
            <div className="flex min-w-0 flex-col gap-1.5">
              <p className="text-sm font-semibold text-white">{t("On screen for")}</p>
              <Segments
                label={t("On screen for")}
                options={DURATIONS.map((seconds) => [seconds, t("{seconds}s", { seconds })])}
                value={alerts.duration}
                onChange={(duration) => set("alerts", { duration })}
              />
            </div>
          </div>
          <Field label={t("Minimum amount for an alert")} hint={t("Smaller tips still count and are listed, they just do not pop up. In the tip's own currency; 0 alerts for every tip.")}>
            {({ id, describedBy }) => (
              <input
                id={id}
                inputMode="decimal"
                autoComplete="off"
                value={String(alerts.minAmount)}
                aria-describedby={describedBy}
                onChange={(event) => set("alerts", { minAmount: event.target.value })}
                className={`${inputClass} tabular-nums`}
              />
            )}
          </Field>
          <div className="flex min-w-0 flex-col gap-1.5">
            <p className="text-sm font-semibold text-white">{t("Accent")}</p>
            <div role="radiogroup" aria-label={t("Accent colour")} className="flex flex-wrap gap-2">
              {PRESET_ACCENTS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  role="radio"
                  aria-checked={settings.colors.accent === hex}
                  aria-label={t(ACCENT_NAMES[hex])}
                  title={t(ACCENT_NAMES[hex])}
                  onClick={() => set("colors", { accent: hex })}
                  className={`h-8 w-8 cursor-pointer rounded-full border-2 outline-none transition-transform duration-200 hover:scale-110 focus-visible:ring-2 focus-visible:ring-qp-accent/60 motion-reduce:hover:scale-100 ${
                    settings.colors.accent === hex ? "border-white" : "border-transparent"
                  }`}
                  style={{ background: hex }}
                />
              ))}
            </div>
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <p className={labelClass}>{t("PREVIEW")}</p>
          <OverlayPreview src={preview} width={800} height={400} title={t("Preview of the tip alert")} message={{ look: alertLook(settings, pro), sample }} />
          <p className="text-xs font-medium text-white/40">{t("A sample tip on loop with your unsaved changes. Real alerts play only when someone tips.")}</p>
        </div>
      </div>

      <div className="mt-8 flex flex-col gap-5 border-t border-qp-line pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-bold text-white">{t("Custom look")}</p>
            <p className="mt-0.5 text-xs font-medium text-white/45">{t("Layout, your own colors, a message template and a sound. Used by the alerts and the supporters list.")}</p>
          </div>
          <ProBadge pro={pro} />
        </div>
        {!pro && (
          <p className="text-sm font-medium text-white/55">
            {usesProLook(settings)
              ? t("Your custom look is kept but not shown on stream on your current plan. It comes back when you upgrade.")
              : t("Your overlays use the default look. A custom look comes with the {plan} plan.", { plan: plan.upgrade ?? "Pro" })}{" "}
            <Link href="/dash/account#plan" className={textLinkClass}>
              {t("See plans")}
            </Link>
          </p>
        )}
        <fieldset disabled={!pro} className="grid min-w-0 grid-cols-1 gap-5 disabled:opacity-60 lg:grid-cols-2">
          <Field label={t("Position on screen")}>
            {({ id }) => (
              <select id={id} value={alerts.position} onChange={(event) => set("alerts", { position: event.target.value })} className={`${inputClass} cursor-pointer [&>option]:bg-qp-surface`}>
                {POSITIONS.map(([key, name]) => (
                  <option key={key} value={key}>
                    {t(name)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <div className="flex min-w-0 flex-col gap-1.5">
            <p className="text-sm font-semibold text-white">{t("Text alignment")}</p>
            <Segments label={t("Text alignment")} options={ALIGNS.map(([key, name]) => [key, t(name)])} value={alerts.align} onChange={(align) => set("alerts", { align })} disabled={!pro} />
          </div>
          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-3 lg:col-span-2">
            <ColorPicker label={t("Accent")} value={settings.colors.accent} defaultValue={DEFAULT_OVERLAY.colors.accent} onChange={(accent) => set("colors", { accent })} hexOnly disabled={!pro} recentKey="overlay" />
            <ColorPicker
              label={t("Card background")}
              value={settings.colors.background}
              defaultValue={DEFAULT_OVERLAY.colors.background}
              onChange={(background) => set("colors", { background })}
              alpha
              hexOnly
              disabled={!pro}
              recentKey="overlay"
            />
            <ColorPicker
              label={t("Text")}
              value={settings.colors.text}
              defaultValue={DEFAULT_OVERLAY.colors.text}
              onChange={(text) => set("colors", { text })}
              hexOnly
              disabled={!pro}
              contrastWith={settings.colors.background}
              contrastLabel={t("Contrast with the card")}
              recentKey="overlay"
            />
          </div>
          <Field
            className="lg:col-span-2"
            label={t("Alert message")}
            optional
            hint={t("Replaces the name line, for example: {example}. Leave it empty for the standard alert.", { example: "{name} tipped {amount}!" })}
          >
            {({ id, describedBy }) => (
              <div className="flex flex-col gap-2">
                <input
                  id={id}
                  value={alerts.template}
                  maxLength={TEMPLATE_MAX}
                  autoComplete="off"
                  aria-describedby={describedBy}
                  onChange={(event) => set("alerts", { template: event.target.value })}
                  className={inputClass}
                />
                <div className="flex flex-wrap gap-1.5" aria-label={t("Insert a placeholder")} role="group">
                  {TEMPLATE_PLACEHOLDERS.map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => insert(key)}
                      className="cursor-pointer rounded-full border border-qp-line bg-white/5 px-2.5 py-1 font-mono text-[11px] font-bold text-white/70 outline-none transition-colors duration-200 hover:border-qp-accent/40 hover:text-white focus-visible:ring-2 focus-visible:ring-qp-accent/60 disabled:cursor-not-allowed"
                    >
                      {"{" + key + "}"}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </Field>
          <div className="flex min-w-0 flex-col gap-3 lg:col-span-2">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white">{t("Alert sound")}</p>
                <p className="text-xs font-medium text-white/45">{t("Played by the overlay itself, so OBS needs Control audio via OBS turned on for the browser source to route it.")}</p>
              </div>
              <Switch on={alerts.sound} onChange={(sound) => set("alerts", { sound })} disabled={!pro} label={t("Alert sound")} />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
              <Field label={t("Sound")}>
                {({ id }) => (
                  <select id={id} value={alerts.soundName} onChange={(event) => set("alerts", { soundName: event.target.value })} className={`${inputClass} cursor-pointer [&>option]:bg-qp-surface`}>
                    {OVERLAY_SOUNDS.map((key) => (
                      <option key={key} value={key}>
                        {t(SOUND_NAMES[key])}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <Field label={t("Volume {volume}%", { volume: alerts.volume })}>
                {({ id }) => (
                  <input
                    id={id}
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={alerts.volume}
                    onChange={(event) => set("alerts", { volume: Number(event.target.value) })}
                    className="h-10 w-full cursor-pointer accent-qp-accent"
                  />
                )}
              </Field>
              <Button onClick={listen}>{t("Play sound")}</Button>
            </div>
          </div>
        </fieldset>
      </div>
    </Panel>
  );
}

function PrivacyPanel({ settings, set }) {
  const t = useT();
  const privacy = settings.privacy;
  const [words, setWords] = useState(privacy.blockedWords.join(", "));
  return (
    <Panel
      id="overlay-privacy"
      label={t("PRIVACY")}
      title={t("What supporters see on stream")}
      description={t("Applies to the alerts and the supporters list on every plan. Only the name a supporter typed is ever shown, never an email or a Discord account.")}
    >
      <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-1.5">
          <p className="text-sm font-semibold text-white">{t("Supporter names")}</p>
          <Segments label={t("Supporter names")} options={NAME_MODES.map(([key, name]) => [key, t(name)])} value={privacy.names} onChange={(names) => set("privacy", { names })} />
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <label className="flex items-center justify-between gap-3 text-sm font-semibold text-white">
            <span>{t("Hide amounts")}</span>
            <Switch on={privacy.hideAmounts} onChange={(hideAmounts) => set("privacy", { hideAmounts })} label={t("Hide amounts")} />
          </label>
          <label className="flex items-center justify-between gap-3 text-sm font-semibold text-white">
            <span>{t("Hide messages")}</span>
            <Switch on={privacy.hideMessages} onChange={(hideMessages) => set("privacy", { hideMessages })} label={t("Hide messages")} />
          </label>
        </div>
        <Field
          className="lg:col-span-2"
          label={t("Words to hide")}
          optional
          counter={`${privacy.blockedWords.length}/${BLOCKED_WORDS_MAX}`}
          hint={t("Separate words with commas. They are masked in names and messages on top of the built-in filter; words of four letters or more also hide longer words that start with them.")}
        >
          {({ id, describedBy }) => (
            <textarea
              id={id}
              rows={2}
              value={words}
              aria-describedby={describedBy}
              onChange={(event) => {
                setWords(event.target.value);
                const list = event.target.value
                  .split(/[,\n]/)
                  .map((word) => word.trim().toLowerCase())
                  .filter(Boolean);
                set("privacy", { blockedWords: [...new Set(list)] });
              }}
              className={`${inputClass} min-h-16 resize-y`}
            />
          )}
        </Field>
      </div>
    </Panel>
  );
}

function SupportersOverlay({ origin, initialToken, currency, settings, set, plan }) {
  const t = useT();
  const { token, test, testing, regenerate } = useOverlayLink("supporters", initialToken);
  const [lang, setLang] = useState("en");
  const supporters = settings.supporters;
  if (!token) return null;
  const url = overlayUrl(origin, "supporters", token, lang);
  const preview = `/overlay/supporters/${token}?${new URLSearchParams({ ...(lang !== "en" ? { lang } : {}), preview: "1", currency }).toString()}`;
  const shown = effectiveOverlay(settings, plan.pro);
  const tips = SAMPLE_TIPS.map((tip) => ({ ...tip, currency }));
  const list =
    supporters.mode === "top"
      ? topSupporters(tips, shown.privacy, supporters.count)
      : tips.slice(0, supporters.count).map((tip) => {
          const { message: _message, ...entry } = displayTip(tip, shown.privacy);
          return entry;
        });

  return (
    <Panel
      id="tip-supporters"
      label={t("SUPPORTERS")}
      title={t("Recent supporters list for OBS")}
      description={t("A small list of your latest supporters, or the top supporters of the month added up by the name on screen. Updates by itself.")}
      actions={
        <>
          <Button size="sm" onClick={test} busy={testing}>
            {t("Send test event")}
          </Button>
          <Button size="sm" variant="ghost" onClick={regenerate}>
            {t("Replace link")}
          </Button>
        </>
      }
    >
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <LinkBox url={url} copyLabel={t("Copy the supporters link")} hint={t("Secret link. Suggested size 450 x 400 for a list, 1200 x 80 for a ticker.")} />
          <LanguageField value={lang} onChange={setLang} />
          <div className="flex min-w-0 flex-col gap-1.5">
            <p className="text-sm font-semibold text-white">{t("Show")}</p>
            <Segments
              label={t("Show")}
              options={[
                ["recent", t("Latest supporters")],
                ["top", t("Top this month")],
              ]}
              value={supporters.mode}
              onChange={(mode) => set("supporters", { mode })}
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:items-end">
            <Field label={t("How many")} hint={t("From {min} to {max}", { min: SUPPORTERS_MIN, max: SUPPORTERS_MAX })}>
              {({ id, describedBy }) => (
                <input
                  id={id}
                  type="number"
                  min={SUPPORTERS_MIN}
                  max={SUPPORTERS_MAX}
                  value={supporters.count}
                  aria-describedby={describedBy}
                  onChange={(event) => set("supporters", { count: Number(event.target.value) })}
                  className={`${inputClass} tabular-nums`}
                />
              )}
            </Field>
            <label className="flex min-h-10 items-center justify-between gap-3 text-sm font-semibold text-white">
              <span>{t("Scrolling ticker")}</span>
              <Switch on={supporters.ticker} onChange={(ticker) => set("supporters", { ticker })} label={t("Scrolling ticker")} />
            </label>
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <p className={labelClass}>{t("PREVIEW")}</p>
          <OverlayPreview
            src={preview}
            width={supporters.ticker ? 1200 : 800}
            height={supporters.ticker ? 120 : 400}
            title={t("Preview of the supporters list")}
            message={{ look: supportersLook(settings, plan.pro), supporters: list }}
          />
          <p className="text-xs font-medium text-white/40">{t("Sample supporters with your unsaved changes. The ticker stands still for viewers who prefer reduced motion.")}</p>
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

function SaveBar({ dirty, busy, onSave, onReset }) {
  const t = useT();
  if (!dirty) return null;
  return (
    <div className="sticky bottom-4 z-20 flex flex-col gap-3 rounded-qp-control border border-qp-accent/35 bg-qp-surface/95 p-4 shadow-2xl backdrop-blur sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm font-semibold text-white">{t("You have unsaved overlay changes.")}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button onClick={onReset} disabled={busy}>
          {t("Discard")}
        </Button>
        <Button variant="primary" onClick={onSave} busy={busy}>
          {t("Save overlay settings")}
        </Button>
      </div>
    </div>
  );
}

export default function OverlayPanel({ origin, initialToken, initialSupportersToken, initialOverlay, initialWebhookUrl, currency, plan }) {
  const t = useT();
  const { toast } = useToast();
  const [settings, setSettings] = useState(initialOverlay);
  const [saved, setSaved] = useState(initialOverlay);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const dirty = JSON.stringify(settings) !== JSON.stringify(saved);
  const set = (section, patch) => setSettings((current) => ({ ...current, [section]: { ...current[section], ...patch } }));

  const save = async () => {
    setBusy(true);
    try {
      const data = await post(t, "/api/tips/settings", { overlay: settings }, "PATCH");
      setSaved(data.settings.overlay);
      setSettings(data.settings.overlay);
      toast(t("Overlay settings saved"), t("Open overlays pick them up within a few seconds."), { type: "success" });
    } catch (error) {
      toast(t("Could not save the overlay settings"), error.message, { type: "error" });
    }
    setBusy(false);
  };

  const reset = () => {
    setSettings(saved);
    setVersion((value) => value + 1);
  };

  return (
    <div className="flex flex-col gap-6">
      <AlertOverlay origin={origin} initialToken={initialToken} currency={currency} settings={settings} set={set} plan={plan} />
      <PrivacyPanel key={version} settings={settings} set={set} />
      <SupportersOverlay origin={origin} initialToken={initialSupportersToken} currency={currency} settings={settings} set={set} plan={plan} />
      <SaveBar dirty={dirty} busy={busy} onSave={save} onReset={reset} />
      <Panel id="obs-steps" label={t("SETUP")} title={t("Add an overlay to OBS")}>
        <ol className="mt-4 flex list-decimal flex-col gap-2 pl-5 text-sm font-medium text-white/65 marker:font-mono marker:text-qp-accent">
          <li>{t("Copy a link above, or a goal's OBS link from the Goals tab.")}</li>
          <li>{t("In OBS, add a source to your scene: Sources, +, Browser.")}</li>
          <li>{t("Paste the link as the URL and set the size: 800 x 400 for alerts, 450 x 400 for the supporters list, 1200 x 160 for a goal bar. Leave the custom CSS as it is.")}</li>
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
