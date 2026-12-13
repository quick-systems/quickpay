"use client";

import { useEffect, useMemo, useState } from "react";

import ColorPicker from "@/components/ui/ColorPicker";
import { Switch } from "@/components/ui/controls";
import { DiscordMessage } from "@/components/personalise/DiscordPreview";
import {
  Choice,
  EditorSection,
  EditorToolbar,
  ErrorBanner,
  LoadingPanel,
  PresetGallery,
  SavedBanner,
  TextSetting,
  VariantsPanel,
  postJson,
  useThemeEditor,
} from "@/components/personalise/EditorKit";
import { BOT_COLOR_KEYS, BOT_COLOR_LABELS, BOT_MAX_VARIANTS, BOT_OPTIONS, BOT_TEXTS, renderBotMessage } from "@/lib/bot-theme";

const TEXT_GROUPS = [
  ["Shop (/buy)", ["shopTitle", "shopIntro", "selectPlaceholder", "codeNotice", "soldOut", "emptyTitle", "emptyBody", "closedTitle"]],
  ["Checkout", ["checkoutTitle", "checkoutBody", "payButton", "checkoutFooter", "expiredTitle", "canceledTitle"]],
  ["After payment", ["completeTitle", "completeBody", "deliveryTitle", "deliveryBody", "deliveryFooter"]],
  ["Purchases and errors", ["purchasesTitle", "purchasesEmpty", "errorTitle"]],
  ["Every panel", ["footer"]],
];

const SAMPLES = [
  { key: "shop", label: "Shop", data: { listing: "**VIP rank** · 9.99 EUR\n-# Priority queue and a gold name\n**Starter kit** · 4.99 EUR\n-# Tools, food and a pet", hasMenu: true, code: "SUMMER" } },
  { key: "checkout", label: "Checkout", data: { url: "https://quickpay.kotelek.dev/pay/preview", legal: "-# You are buying from this server's seller. quickpay runs the checkout." } },
  { key: "complete", label: "Paid", data: { product: "VIP rank" } },
  { key: "delivery", label: "Delivery DM", ephemeral: false, data: { product: "VIP rank", extra: ["-# Your role has been added in **Blockhaven**.", "divider", "### Your code\n```\nVIP-7Q2X-91KD\n```"], showFooter: true } },
  { key: "purchases", label: "Purchases", data: { body: "**VIP rank** · 9.99 EUR · bought today\n**Starter kit** · 4.99 EUR · bought last week" } },
  { key: "closed", label: "Warning", data: { reason: "This server's seller has not connected Stripe yet, so nothing can be sold here." } },
  { key: "error", label: "Error", data: { body: "Couldn't start checkout. Try again in a moment." } },
  { key: "expired", label: "Expired", data: { product: "VIP rank" } },
];

export default function BotThemeEditor({ guildId }) {
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState("");
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/guilds/${encodeURIComponent(guildId)}/bot-theme`, { cache: "no-store" })
      .then((res) => res.json().then((body) => ({ res, body })))
      .then(({ res, body }) => {
        if (cancelled) return;
        if (!res.ok || body.error) setLoadError(body.message || "The editor could not load");
        else setData(body);
      })
      .catch(() => !cancelled && setLoadError("The editor could not load. Check your connection."));
    return () => {
      cancelled = true;
    };
  }, [guildId]);
  if (loadError) return <ErrorBanner message={loadError} />;
  if (!data) return <LoadingPanel />;
  return <Editor guildId={guildId} initial={data} />;
}

function Editor({ guildId, initial }) {
  const editor = useThemeEditor(initial.draft ?? initial.published ?? initial.defaults);
  const [server, setServer] = useState(initial);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState(null);
  const [sample, setSample] = useState("shop");
  const theme = editor.value;
  const base = initial.presets.find((preset) => preset.id === theme.preset)?.theme ?? initial.defaults;
  const url = `/api/guilds/${encodeURIComponent(guildId)}/bot-theme`;
  const errorFor = (path) => failure?.errors?.find((item) => item.path === path)?.message;

  const run = async (kind, body, message) => {
    setBusy(kind);
    setFailure(null);
    setNotice("");
    try {
      const next = await postJson(url, body);
      setServer(next);
      if (kind !== "variant") editor.saved(body.theme ?? theme);
      setNotice(message);
      setTimeout(() => setNotice(""), 3500);
      return true;
    } catch (error) {
      setFailure({ message: error.message, errors: error.errors });
      return false;
    } finally {
      setBusy("");
    }
  };

  const active = SAMPLES.find((item) => item.key === sample) ?? SAMPLES[0];
  const rendered = useMemo(() => renderBotMessage(active.key, theme, active.data), [active, theme]);
  const status = server.published && JSON.stringify(server.published) === JSON.stringify(theme) ? "Published" : server.draft ? "Draft saved" : "Not published yet";
  const textValue = (key) => (typeof theme.texts?.[key] === "string" ? theme.texts[key] : (base.texts?.[key] ?? BOT_TEXTS[key].fallback));

  return (
    <div className="flex flex-col gap-4">
      <EditorToolbar
        editor={editor}
        status={status}
        busy={busy}
        publishedAt={server.publishedAt}
        onSave={() => run("save", { action: "save_draft", theme }, "Draft saved. The bot keeps using the published design.")}
        onPublish={() => run("publish", { action: "publish", theme }, "Published. The bot picks it up within a minute, /buy right away.")}
        onReset={() => editor.replace({ ...base, preset: theme.preset ?? null })}
      />
      <SavedBanner message={notice} />
      <ErrorBanner message={failure?.message} errors={failure?.errors} />

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[400px_minmax(0,1fr)]">
        <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0d0a12] xl:max-h-[calc(100vh-180px)] xl:overflow-y-auto">
          <EditorSection title="Presets" description="Presets change colors, headings, separators and wording.">
            <PresetGallery
              presets={initial.presets}
              activeId={theme.preset}
              swatches={(preset) => [preset.theme.colors.shop, preset.theme.colors.checkout, preset.theme.colors.purchases, preset.theme.colors.success, preset.theme.colors.error]}
              onApply={(preset) => editor.replace({ ...preset.theme, preset: preset.id, media: theme.media })}
            />
          </EditorSection>
          <EditorSection title="Colors" description="The colored bar on each panel. HEX only.">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
              {BOT_COLOR_KEYS.map((key) => (
                <ColorPicker
                  key={key}
                  label={BOT_COLOR_LABELS[key]}
                  value={theme.colors[key]}
                  defaultValue={base.colors[key]}
                  onChange={(value) => editor.set(`colors.${key}`, value)}
                  error={errorFor(`colors.${key}`)}
                  hexOnly
                  recentKey={`bot-${guildId}`}
                />
              ))}
            </div>
          </EditorSection>
          <EditorSection title="Style" defaultOpen={false}>
            <Choice label="Headings" value={theme.style.headings} options={BOT_OPTIONS.headings} defaultValue={base.style.headings} onChange={(value) => editor.set("style.headings", value)} />
            <Choice label="Between sections" value={theme.style.separators} options={[{ value: "lines", label: "lines" }, { value: "space", label: "space only" }]} defaultValue={base.style.separators} onChange={(value) => editor.set("style.separators", value)} />
            <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 px-3 py-2.5">
              <span>
                <span className="block text-xs font-bold text-white/70">Timestamp on every panel</span>
                <span className="block text-[11px] font-medium text-white/35">Shown in each buyer&apos;s own time zone.</span>
              </span>
              <Switch on={theme.style.timestamp} onChange={(value) => editor.set("style.timestamp", value)} label="Timestamp on every panel" size="sm" />
            </div>
            <TextSetting label="Emoji on the pay button" value={theme.style.payEmoji} maxLength={16} placeholder="🛒" defaultValue={base.style.payEmoji} error={errorFor("style.payEmoji")} hint="One standard emoji. Discord shows link buttons in grey; that style cannot change." onChange={(value) => editor.set("style.payEmoji", value)} />
          </EditorSection>
          <EditorSection title="Images" defaultOpen={false}>
            <TextSetting label="Thumbnail (shop, checkout, delivery)" value={theme.media.thumbnailUrl} maxLength={512} placeholder="https://..." defaultValue="" error={errorFor("media.thumbnailUrl")} onChange={(value) => editor.set("media.thumbnailUrl", value)} />
            <TextSetting label="Banner above the shop" value={theme.media.bannerUrl} maxLength={512} placeholder="https://..." defaultValue="" error={errorFor("media.bannerUrl")} onChange={(value) => editor.set("media.bannerUrl", value)} />
          </EditorSection>
          {TEXT_GROUPS.map(([title, keys]) => (
            <EditorSection key={title} title={`Texts: ${title}`} defaultOpen={false}>
              {keys.map((key) => (
                <TextSetting
                  key={key}
                  label={BOT_TEXTS[key].label}
                  value={textValue(key)}
                  maxLength={BOT_TEXTS[key].max}
                  defaultValue={base.texts?.[key] ?? BOT_TEXTS[key].fallback}
                  multiline={BOT_TEXTS[key].max > 120}
                  error={errorFor(`texts.${key}`)}
                  hint={BOT_TEXTS[key].placeholders ? `Use ${BOT_TEXTS[key].placeholders.map((name) => `{${name}}`).join(", ")} for the live value. **bold** works.` : BOT_TEXTS[key].optional ? "Optional." : undefined}
                  onChange={(value) => editor.set(`texts.${key}`, value)}
                />
              ))}
            </EditorSection>
          ))}
          <EditorSection title="Your variants" defaultOpen={false}>
            <VariantsPanel
              variants={server.variants}
              max={BOT_MAX_VARIANTS}
              busy={busy}
              onSave={(name) => run("variant", { action: "save_variant", name, theme }, `Variant "${name}" saved.`)}
              onApply={(variant) => editor.replace(variant.theme)}
              onDelete={(variant) => run("variant", { action: "delete_variant", id: variant.id }, `Variant "${variant.name}" deleted.`)}
            />
          </EditorSection>
          <p className="px-5 pb-5 text-[11px] font-medium text-white/35">Product data, prices, legal notices, buttons&apos; actions and permissions always come from quickpay.</p>
        </div>

        <div className="flex flex-col gap-3 xl:sticky xl:top-24">
          <div role="tablist" aria-label="Message to preview" className="flex flex-wrap gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1">
            {SAMPLES.map((item) => (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={item.key === sample}
                onClick={() => setSample(item.key)}
                className={`cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-bold outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-[#b66dff]/60 ${
                  item.key === sample ? "bg-white/10 text-white" : "text-white/50 hover:text-white"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#313338] py-4" aria-live="polite">
            <p className="px-4 pb-2 text-xs font-semibold text-[#949ba4]">#shop</p>
            <DiscordMessage rendered={rendered} ephemeral={active.ephemeral !== false} />
          </div>
          <p className="text-[11px] font-medium text-white/35">Rendered by the same code the bot uses. Images load from your links.</p>
        </div>
      </div>
    </div>
  );
}
