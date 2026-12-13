"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import ColorPicker from "@/components/ui/ColorPicker";
import {
  Choice,
  DeviceToggle,
  EditorSection,
  EditorToolbar,
  ErrorBanner,
  LoadingPanel,
  PresetGallery,
  SavedBanner,
  SliderSetting,
  TextSetting,
  VariantsPanel,
  postJson,
  useThemeEditor,
} from "@/components/personalise/EditorKit";
import { CHECKOUT_COLOR_KEYS, CHECKOUT_COLOR_LABELS, CHECKOUT_LIMITS, CHECKOUT_OPTIONS, MAX_VARIANTS, publicCheckoutTheme } from "@/lib/checkout-theme";

const CONTRAST = { text: ["background", "Contrast on background", 4.5], muted: ["background", "Contrast on background", 3], background: ["text", "Text contrast", 4.5], surface: ["text", "Text contrast", 4.5] };

function PopupPreview({ theme, sample, device }) {
  const frame = useRef(null);
  const [ready, setReady] = useState(false);

  const send = useCallback(() => {
    const target = frame.current?.contentWindow;
    if (!target) return;
    target.postMessage({ type: "quickpay:preview", theme: publicCheckoutTheme(theme), button: sample, open: true }, window.location.origin);
  }, [theme, sample]);

  useEffect(() => {
    const listen = (event) => {
      if (event.origin !== window.location.origin || event.source !== frame.current?.contentWindow) return;
      if (event.data?.type === "quickpay:preview-ready") setReady(true);
    };
    window.addEventListener("message", listen);
    return () => window.removeEventListener("message", listen);
  }, []);

  useEffect(() => {
    if (ready) send();
  }, [ready, send]);

  const width = device === "mobile" ? 390 : "100%";
  return (
    <div className="flex h-full min-h-[560px] items-start justify-center overflow-hidden rounded-2xl border border-white/10 bg-[#07050a] p-3">
      <iframe
        ref={frame}
        title="Checkout popup preview"
        src="/popup-preview"
        onLoad={() => setReady(false)}
        className="h-[640px] rounded-xl border-0 bg-white transition-[width] duration-300 motion-reduce:transition-none"
        style={{ width, maxWidth: "100%" }}
      />
    </div>
  );
}

export default function PopupThemeEditor({ websiteId, domain, sample }) {
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/websites/${encodeURIComponent(websiteId)}/checkout-theme`, { cache: "no-store" })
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
  }, [websiteId]);

  if (loadError) return <ErrorBanner message={loadError} />;
  if (!data) return <LoadingPanel />;
  return <Editor websiteId={websiteId} domain={domain} sample={sample} initial={data} />;
}

function Editor({ websiteId, domain, sample, initial }) {
  const start = initial.draft ?? initial.published ?? initial.defaults;
  const editor = useThemeEditor(start);
  const [server, setServer] = useState(initial);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState(null);
  const [device, setDevice] = useState("desktop");
  const theme = editor.value;
  const defaults = initial.presets.find((preset) => preset.id === theme.preset)?.theme ?? initial.defaults;
  const url = `/api/websites/${encodeURIComponent(websiteId)}/checkout-theme`;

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

  const status = server.published && JSON.stringify(server.published) === JSON.stringify(theme) ? "Published" : server.draft ? "Draft saved" : "Not published yet";
  const color = (key) => (
    <ColorPicker
      key={key}
      label={CHECKOUT_COLOR_LABELS[key]}
      value={theme.colors[key]}
      defaultValue={defaults.colors[key]}
      onChange={(value) => editor.set(`colors.${key}`, value)}
      contrastWith={CONTRAST[key] ? theme.colors[CONTRAST[key][0]] : null}
      contrastLabel={CONTRAST[key]?.[1]}
      contrastMin={CONTRAST[key]?.[2] ?? 4.5}
      hexOnly
      recentKey={`popup-${websiteId}`}
    />
  );

  return (
    <div className="flex flex-col gap-4">
      <EditorToolbar
        editor={editor}
        status={status}
        busy={busy}
        publishedAt={server.publishedAt}
        onSave={() => run("save", { action: "save_draft", theme }, "Draft saved. Your live popup did not change.")}
        onPublish={() => run("publish", { action: "publish", theme }, `Published. Buyers on ${domain} now see this popup.`)}
        onReset={() => editor.replace({ ...defaults, preset: theme.preset ?? null, branding: theme.branding })}
      />
      <SavedBanner message={notice} />
      <ErrorBanner message={failure?.message} errors={failure?.errors} />
      {server.warnings?.length ? (
        <p className="rounded-xl border border-amber-400/30 bg-amber-400/[0.06] px-4 py-2.5 text-xs font-medium text-amber-300">{server.warnings[0].message}</p>
      ) : null}

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[400px_minmax(0,1fr)]">
        <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0d0a12] xl:max-h-[calc(100vh-180px)] xl:overflow-y-auto">
          <EditorSection title="Presets" description="Each preset changes colors, shape, type and layout. Your texts stay.">
            <PresetGallery
              presets={initial.presets}
              activeId={theme.preset}
              swatches={(preset) => [preset.theme.colors.background, preset.theme.colors.surface, preset.theme.colors.button, preset.theme.colors.accent, preset.theme.colors.text]}
              onApply={(preset) => editor.replace({ ...preset.theme, preset: preset.id, branding: theme.branding })}
            />
          </EditorSection>
          <EditorSection title="Colors" description="Every color is checked on the server. HEX only.">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">{CHECKOUT_COLOR_KEYS.map(color)}</div>
          </EditorSection>
          <EditorSection title="Shape and spacing" defaultOpen={false}>
            <SliderSetting label="Popup corner radius" value={theme.appearance.radius} min={0} max={CHECKOUT_LIMITS.radiusMax} defaultValue={defaults.appearance.radius} onChange={(value) => editor.set("appearance.radius", value)} />
            <Choice label="Button shape" value={theme.appearance.buttonShape} options={CHECKOUT_OPTIONS.buttonShape} defaultValue={defaults.appearance.buttonShape} onChange={(value) => editor.set("appearance.buttonShape", value)} />
            {theme.appearance.buttonShape === "rounded" ? (
              <SliderSetting label="Button corner radius" value={Math.min(theme.appearance.buttonRadius, 28)} min={0} max={28} defaultValue={Math.min(defaults.appearance.buttonRadius, 28)} onChange={(value) => editor.set("appearance.buttonRadius", value)} />
            ) : null}
            <Choice label="Button style" value={theme.appearance.buttonVariant} options={CHECKOUT_OPTIONS.buttonVariant} defaultValue={defaults.appearance.buttonVariant} onChange={(value) => editor.set("appearance.buttonVariant", value)} />
            <Choice label="Form fields (Stripe)" value={theme.appearance.fieldShape} options={CHECKOUT_OPTIONS.fieldShape} defaultValue={defaults.appearance.fieldShape} onChange={(value) => editor.set("appearance.fieldShape", value)} hint="Applied to the card form and payment method tiles inside the Stripe checkout." />
            <Choice label="Shadow" value={theme.appearance.shadow} options={CHECKOUT_OPTIONS.shadow} defaultValue={defaults.appearance.shadow} onChange={(value) => editor.set("appearance.shadow", value)} />
            <Choice
              label="Border"
              value={theme.appearance.borderWidth}
              options={CHECKOUT_OPTIONS.borderWidth.map((value) => ({ value, label: value ? `${value}px` : "none" }))}
              defaultValue={defaults.appearance.borderWidth}
              onChange={(value) => editor.set("appearance.borderWidth", value)}
            />
            <Choice label="Spacing" value={theme.appearance.spacing} options={CHECKOUT_OPTIONS.spacing} defaultValue={defaults.appearance.spacing} onChange={(value) => editor.set("appearance.spacing", value)} />
            <Choice label="Popup width" value={theme.appearance.width} options={CHECKOUT_OPTIONS.width} defaultValue={defaults.appearance.width} onChange={(value) => editor.set("appearance.width", value)} />
            <Choice label="Font" value={theme.appearance.font} options={CHECKOUT_OPTIONS.font} defaultValue={defaults.appearance.font} onChange={(value) => editor.set("appearance.font", value)} hint="Also used by the Stripe form." />
          </EditorSection>
          <EditorSection title="Branding" defaultOpen={false}>
            <TextSetting label="Shop name" value={theme.branding.shopName} maxLength={CHECKOUT_LIMITS.shopName} placeholder={domain} defaultValue="" onChange={(value) => editor.set("branding.shopName", value)} />
            <TextSetting label="Text under the name" value={theme.branding.tagline} maxLength={CHECKOUT_LIMITS.tagline} defaultValue="" onChange={(value) => editor.set("branding.tagline", value)} />
            <TextSetting label="Logo link" value={theme.branding.logoUrl} maxLength={CHECKOUT_LIMITS.url} placeholder="https://your-site.com/logo.png" defaultValue="" hint="An https image. Shown at most 28px high." onChange={(value) => editor.set("branding.logoUrl", value)} />
            <TextSetting label="Footer" value={theme.branding.footer} maxLength={CHECKOUT_LIMITS.footer} defaultValue="" multiline onChange={(value) => editor.set("branding.footer", value)} />
            <p className="text-[11px] font-medium text-white/35">The seller notice and Stripe&apos;s own name for your account always stay visible. Amount, currency and recipient cannot be changed here.</p>
          </EditorSection>
          <EditorSection title="Layout" defaultOpen={false}>
            <Choice label="Header" value={theme.layout.headerAlign} options={CHECKOUT_OPTIONS.headerAlign} defaultValue={defaults.layout.headerAlign} onChange={(value) => editor.set("layout.headerAlign", value)} />
            <Choice label="Order summary" value={theme.layout.summary} options={CHECKOUT_OPTIONS.summary} defaultValue={defaults.layout.summary} onChange={(value) => editor.set("layout.summary", value)} />
            <Choice label="On phones" value={theme.layout.mobile} options={[{ value: "sheet", label: "bottom sheet" }, { value: "centered", label: "centered" }]} defaultValue={defaults.layout.mobile} onChange={(value) => editor.set("layout.mobile", value)} />
          </EditorSection>
          <EditorSection title="Your variants" defaultOpen={false}>
            <VariantsPanel
              variants={server.variants}
              max={MAX_VARIANTS}
              busy={busy}
              onSave={(name) => run("variant", { action: "save_variant", name, theme }, `Variant "${name}" saved.`)}
              onApply={(variant) => editor.replace(variant.theme)}
              onDelete={(variant) => run("variant", { action: "delete_variant", id: variant.id }, `Variant "${variant.name}" deleted.`)}
            />
          </EditorSection>
        </div>

        <div className="flex flex-col gap-3 xl:sticky xl:top-24">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-[10px] tracking-[0.24em] text-white/35">LIVE PREVIEW, REAL CHECKOUT SCRIPT</p>
            <DeviceToggle device={device} onChange={setDevice} />
          </div>
          <PopupPreview theme={theme} sample={sample} device={device} />
        </div>
      </div>
    </div>
  );
}
