"use client";

import { useEffect, useMemo, useState } from "react";

import ColorPicker from "@/components/ui/ColorPicker";
import { Switch } from "@/components/ui/controls";
import { panelClass, segmentClass, segmentGroupClass } from "@/components/ui/styles";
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
  useFailureText,
  useThemeEditor,
} from "@/components/personalise/EditorKit";
import { useT } from "@/components/i18n/I18nProvider";
import { msg } from "@/lib/i18n";
import { BOT_COLOR_KEYS, BOT_COLOR_LABELS, BOT_MAX_VARIANTS, BOT_OPTIONS, BOT_TEXTS, renderBotMessage } from "@/lib/bot-theme";

const TEXT_GROUPS = [
  [msg("Shop (/buy)"), ["shopTitle", "shopIntro", "selectPlaceholder", "codeNotice", "soldOut", "emptyTitle", "emptyBody", "closedTitle"]],
  [msg("Checkout"), ["checkoutTitle", "checkoutBody", "payButton", "checkoutFooter", "expiredTitle", "canceledTitle"]],
  [msg("After payment"), ["completeTitle", "completeBody", "deliveryTitle", "deliveryBody", "deliveryFooter"]],
  [msg("Purchases and errors"), ["purchasesTitle", "purchasesEmpty", "errorTitle"]],
  [msg("Every panel"), ["footer"]],
];

const COLOR_LABELS = {
  primary: msg("Primary"),
  shop: msg("Shop panel"),
  checkout: msg("Checkout panel"),
  purchases: msg("Purchases panel"),
  success: msg("Success and delivery"),
  error: msg("Errors"),
  warning: msg("Warnings"),
  info: msg("Info and help"),
};

const TEXT_LABELS = {
  shopTitle: msg("Shop title"),
  shopIntro: msg("Shop intro"),
  codeNotice: msg("Discount code notice"),
  selectPlaceholder: msg("Product menu placeholder"),
  soldOut: msg("Sold out text"),
  emptyTitle: msg("No products title"),
  emptyBody: msg("No products text"),
  closedTitle: msg("Shop closed title"),
  checkoutTitle: msg("Checkout title"),
  checkoutBody: msg("Checkout text"),
  payButton: msg("Pay button label"),
  checkoutFooter: msg("Checkout footnote"),
  completeTitle: msg("Payment complete title"),
  completeBody: msg("Payment complete text"),
  deliveryTitle: msg("Delivery DM title"),
  deliveryBody: msg("Delivery DM text"),
  deliveryFooter: msg("Delivery DM footnote"),
  purchasesTitle: msg("Purchases title"),
  purchasesEmpty: msg("No purchases text"),
  errorTitle: msg("Error title"),
  expiredTitle: msg("Expired link title"),
  canceledTitle: msg("Canceled checkout title"),
  footer: msg("Footer on every panel"),
};

const PRESET_DESCRIPTIONS = {
  quickpay: msg("The original violet panels with clear dividers."),
  minimal: msg("Quiet grey panels, small headings and air instead of lines."),
  arcade: msg("Loud neon colors, big headings, emoji and a timestamp on every panel."),
  royal: msg("Gold and deep purple with medium headings, made for ranks and perks."),
  business: msg("Navy and steel, plain wording and timestamps for record keeping."),
};

const OPTION_LABELS = { large: msg("large"), medium: msg("medium"), small: msg("small") };

const SAMPLES = [
  { key: "shop", label: msg("Shop"), data: { listing: "**VIP rank** · 9.99 EUR\n-# Priority queue and a gold name\n**Starter kit** · 4.99 EUR\n-# Tools, food and a pet", hasMenu: true, code: "SUMMER" } },
  { key: "checkout", label: msg("Checkout"), data: { url: "https://quickpay.kotelek.dev/pay/preview", legal: "-# You are buying from this server's seller. quickpay runs the checkout." } },
  { key: "complete", label: msg("Paid"), data: { product: "VIP rank" } },
  { key: "delivery", label: msg("Delivery DM"), ephemeral: false, data: { product: "VIP rank", extra: ["-# Your role has been added in **Blockhaven**.", "divider", "### Your code\n```\nVIP-7Q2X-91KD\n```"], showFooter: true } },
  { key: "purchases", label: msg("Purchases"), data: { body: "**VIP rank** · 9.99 EUR · bought today\n**Starter kit** · 4.99 EUR · bought last week" } },
  { key: "closed", label: msg("Warning"), data: { reason: "This server's seller has not connected Stripe yet, so nothing can be sold here." } },
  { key: "error", label: msg("Error"), data: { body: "Couldn't start checkout. Try again in a moment." } },
  { key: "expired", label: msg("Expired"), data: { product: "VIP rank" } },
];

export default function BotThemeEditor({ guildId }) {
  const t = useT();
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState("");
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/guilds/${encodeURIComponent(guildId)}/bot-theme`, { cache: "no-store" })
      .then((res) => res.json().then((body) => ({ res, body })))
      .then(({ res, body }) => {
        if (cancelled) return;
        if (!res.ok || body.error) setLoadError(t.api(body.message, "The editor could not load"));
        else setData(body);
      })
      .catch(() => !cancelled && setLoadError(t("The editor could not load. Check your connection.")));
    return () => {
      cancelled = true;
    };
  }, [guildId, t]);
  if (loadError) return <ErrorBanner message={loadError} />;
  if (!data) return <LoadingPanel />;
  return <Editor guildId={guildId} initial={data} />;
}

function Editor({ guildId, initial }) {
  const t = useT();
  const failureText = useFailureText();
  const editor = useThemeEditor(initial.draft ?? initial.published ?? initial.defaults);
  const [server, setServer] = useState(initial);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState(null);
  const [sample, setSample] = useState("shop");
  const theme = editor.value;
  const base = initial.presets.find((preset) => preset.id === theme.preset)?.theme ?? initial.defaults;
  const url = `/api/guilds/${encodeURIComponent(guildId)}/bot-theme`;
  const errorFor = (path) => t.api(failure?.errors?.find((item) => item.path === path)?.message);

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
      setFailure({ message: failureText(error), errors: error.errors });
      return false;
    } finally {
      setBusy("");
    }
  };

  const active = SAMPLES.find((item) => item.key === sample) ?? SAMPLES[0];
  const rendered = useMemo(() => renderBotMessage(active.key, theme, active.data), [active, theme]);
  const status = server.published && JSON.stringify(server.published) === JSON.stringify(theme) ? msg("Published") : server.draft ? msg("Draft saved") : msg("Not published yet");
  const textValue = (key) => (typeof theme.texts?.[key] === "string" ? theme.texts[key] : (base.texts?.[key] ?? BOT_TEXTS[key].fallback));

  return (
    <div className="flex flex-col gap-4">
      <EditorToolbar
        editor={editor}
        status={status}
        busy={busy}
        publishedAt={server.publishedAt}
        onSave={() => run("save", { action: "save_draft", theme }, t("Draft saved. The bot keeps using the published design."))}
        onPublish={() => run("publish", { action: "publish", theme }, t("Published. The bot picks it up within a minute, /buy right away."))}
        onReset={() => editor.replace({ ...base, preset: theme.preset ?? null })}
      />
      <SavedBanner message={notice} />
      <ErrorBanner message={failure?.message} errors={failure?.errors} />

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[400px_minmax(0,1fr)]">
        <div className={`overflow-hidden ${panelClass} xl:max-h-[calc(100vh-180px)] xl:overflow-y-auto`}>
          <EditorSection title={t("Presets")} description={t("Presets change colors, headings, separators and wording.")}>
            <PresetGallery
              presets={initial.presets.map((preset) => ({ ...preset, description: PRESET_DESCRIPTIONS[preset.id] ?? preset.description }))}
              activeId={theme.preset}
              swatches={(preset) => [preset.theme.colors.shop, preset.theme.colors.checkout, preset.theme.colors.purchases, preset.theme.colors.success, preset.theme.colors.error]}
              onApply={(preset) => editor.replace({ ...preset.theme, preset: preset.id, media: theme.media })}
            />
          </EditorSection>
          <EditorSection title={t("Colors")} description={t("The colored bar on each panel. HEX only.")}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
              {BOT_COLOR_KEYS.map((key) => (
                <ColorPicker
                  key={key}
                  label={t(COLOR_LABELS[key] ?? BOT_COLOR_LABELS[key])}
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
          <EditorSection title={t("Style")} defaultOpen={false}>
            <Choice label={t("Headings")} value={theme.style.headings} options={BOT_OPTIONS.headings.map((value) => ({ value, label: OPTION_LABELS[value] ? t(OPTION_LABELS[value]) : value }))} defaultValue={base.style.headings} onChange={(value) => editor.set("style.headings", value)} />
            <Choice label={t("Between sections")} value={theme.style.separators} options={[{ value: "lines", label: t("lines") }, { value: "space", label: t("space only") }]} defaultValue={base.style.separators} onChange={(value) => editor.set("style.separators", value)} />
            <div className="flex items-center justify-between gap-3 rounded-qp-control border border-qp-line px-3 py-2.5">
              <span>
                <span className="block text-xs font-semibold text-white/70">{t("Timestamp on every panel")}</span>
                <span className="block text-xs font-medium text-white/40">{t("Shown in each buyer's own time zone.")}</span>
              </span>
              <Switch on={theme.style.timestamp} onChange={(value) => editor.set("style.timestamp", value)} label={t("Timestamp on every panel")} size="sm" />
            </div>
            <TextSetting label={t("Emoji on the pay button")} value={theme.style.payEmoji} maxLength={16} placeholder="🛒" defaultValue={base.style.payEmoji} error={errorFor("style.payEmoji")} hint={t("One standard emoji. Discord shows link buttons in grey; that style cannot change.")} onChange={(value) => editor.set("style.payEmoji", value)} />
          </EditorSection>
          <EditorSection title={t("Images")} defaultOpen={false}>
            <TextSetting label={t("Thumbnail (shop, checkout, delivery)")} value={theme.media.thumbnailUrl} maxLength={512} placeholder="https://..." defaultValue="" error={errorFor("media.thumbnailUrl")} onChange={(value) => editor.set("media.thumbnailUrl", value)} />
            <TextSetting label={t("Banner above the shop")} value={theme.media.bannerUrl} maxLength={512} placeholder="https://..." defaultValue="" error={errorFor("media.bannerUrl")} onChange={(value) => editor.set("media.bannerUrl", value)} />
          </EditorSection>
          {TEXT_GROUPS.map(([title, keys]) => (
            <EditorSection key={title} title={t("Texts: {group}", { group: t(title) })} defaultOpen={false}>
              {keys.map((key) => (
                <TextSetting
                  key={key}
                  label={t(TEXT_LABELS[key] ?? BOT_TEXTS[key].label)}
                  value={textValue(key)}
                  maxLength={BOT_TEXTS[key].max}
                  defaultValue={base.texts?.[key] ?? BOT_TEXTS[key].fallback}
                  multiline={BOT_TEXTS[key].max > 120}
                  error={errorFor(`texts.${key}`)}
                  hint={BOT_TEXTS[key].placeholders ? t("Use {names} for the live value. **bold** works.", { names: BOT_TEXTS[key].placeholders.map((name) => `{${name}}`).join(", ") }) : BOT_TEXTS[key].optional ? t("Optional.") : undefined}
                  onChange={(value) => editor.set(`texts.${key}`, value)}
                />
              ))}
            </EditorSection>
          ))}
          <EditorSection title={t("Your variants")} defaultOpen={false}>
            <VariantsPanel
              variants={server.variants}
              max={BOT_MAX_VARIANTS}
              busy={busy}
              onSave={(name) => run("variant", { action: "save_variant", name, theme }, t("Variant \"{name}\" saved.", { name }))}
              onApply={(variant) => editor.replace(variant.theme)}
              onDelete={(variant) => run("variant", { action: "delete_variant", id: variant.id }, t("Variant \"{name}\" deleted.", { name: variant.name }))}
            />
          </EditorSection>
          <p className="px-5 pb-5 text-xs font-medium text-white/40">{t("Product data, prices, legal notices, buttons' actions and permissions always come from quickpay.")}</p>
        </div>

        <div className="flex flex-col gap-3 xl:sticky xl:top-24">
          <div role="tablist" aria-label={t("Message to preview")} className={`${segmentGroupClass} flex-wrap`}>
            {SAMPLES.map((item) => (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={item.key === sample}
                onClick={() => setSample(item.key)}
                className={segmentClass(item.key === sample)}
              >
                {t(item.label)}
              </button>
            ))}
          </div>
          <div className="overflow-hidden rounded-qp-panel border border-qp-line bg-[#313338] py-4" aria-live="polite">
            <p className="px-4 pb-2 text-xs font-semibold text-[#949ba4]">#shop</p>
            <DiscordMessage rendered={rendered} ephemeral={active.ephemeral !== false} />
          </div>
          <p className="text-xs font-medium text-white/40">{t("Rendered by the same code the bot uses. Images load from your links.")}</p>
        </div>
      </div>
    </div>
  );
}
