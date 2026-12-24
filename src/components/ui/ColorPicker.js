"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { useT } from "@/components/i18n/I18nProvider";
import { colorFormat, contrast, formatColor, hsvToRgb, parseColor, rgbToHsl } from "@/lib/color";
import { commitText, hsvaFrom, keyStep, outputColor, pointToRatio, pointToSv, pushRecent, readRecent, sameColor, writeRecent } from "@/lib/color-picker";

const CHECKER = "repeating-conic-gradient(#8a8a94 0% 25%, #d4d4da 0% 50%) 50% / 10px 10px";
const FORMATS = ["hex", "rgb", "hsl"];
const PANEL_WIDTH = 272;
const GAP = 8;

const fieldClass =
  "w-full rounded-lg border border-white/10 bg-black/30 px-2 py-1.5 font-mono text-xs text-white outline-none transition-colors duration-150 focus:border-[var(--picker-accent,#a855f7)] focus:ring-2 focus:ring-[var(--picker-accent,#a855f7)]/25";
const toolClass =
  "inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 text-[11px] font-bold text-white/70 outline-none transition-colors duration-200 hover:border-purple-500/40 hover:text-white focus-visible:ring-2 focus-visible:ring-[var(--picker-accent,#a855f7)]/60 disabled:cursor-not-allowed disabled:opacity-40";

function Swatch({ color, className = "", style }) {
  return (
    <span className={`relative block overflow-hidden ${className}`} style={{ background: CHECKER, ...style }} aria-hidden="true">
      <span className="absolute inset-0" style={{ background: color }} />
    </span>
  );
}

function useDrag(onMove) {
  return useCallback(
    (event) => {
      if (event.button !== undefined && event.button !== 0) return;
      const target = event.currentTarget;
      event.preventDefault();
      target.focus({ preventScroll: true });
      target.setPointerCapture?.(event.pointerId);
      onMove(event, target.getBoundingClientRect());
      const move = (next) => onMove(next, target.getBoundingClientRect());
      const stop = () => {
        target.removeEventListener("pointermove", move);
        target.removeEventListener("pointerup", stop);
        target.removeEventListener("pointercancel", stop);
      };
      target.addEventListener("pointermove", move);
      target.addEventListener("pointerup", stop);
      target.addEventListener("pointercancel", stop);
    },
    [onMove]
  );
}

function ChannelInputs({ hsva, format, alpha, onCommit, labelId }) {
  const t = useT();
  const channelNames = { R: t("Red"), G: t("Green"), B: t("Blue"), H: t("Hue"), S: t("Saturation"), L: t("Lightness") };
  const rgb = hsvToRgb(hsva);
  const hsl = rgbToHsl(rgb);
  const a = Math.round((hsva.a ?? 1) * 100);
  const [hexDraft, setHexDraft] = useState(null);
  const hex = formatColor({ ...rgb, a: hsva.a }, "hex", { alpha });
  const channels =
    format === "rgb"
      ? [
          ["R", rgb.r, 255, (v) => ({ ...rgb, r: v })],
          ["G", rgb.g, 255, (v) => ({ ...rgb, g: v })],
          ["B", rgb.b, 255, (v) => ({ ...rgb, b: v })],
        ]
      : [
          ["H", hsl.h, 360, (v) => ({ ...hsl, h: v })],
          ["S", hsl.s, 100, (v) => ({ ...hsl, s: v })],
          ["L", hsl.l, 100, (v) => ({ ...hsl, l: v })],
        ];
  if (format === "hex") {
    return (
      <label className="block">
        <span className="sr-only" id={`${labelId}-hex`}>
          {t("HEX value")}
        </span>
        <input
          aria-labelledby={`${labelId}-hex`}
          value={hexDraft ?? hex}
          spellCheck={false}
          maxLength={9}
          onChange={(event) => {
            setHexDraft(event.target.value);
            const next = event.target.value.trim();
            if (/^#?([0-9a-f]{6}|[0-9a-f]{8})$/i.test(next)) onCommit(next.startsWith("#") ? next : `#${next}`, "hex");
          }}
          onBlur={() => setHexDraft(null)}
          className={fieldClass}
        />
      </label>
    );
  }
  const commitChannel = (make, raw, max) => {
    const number = Number(raw);
    if (raw === "" || !Number.isFinite(number)) return;
    const value = Math.min(max, Math.max(0, Math.round(number)));
    const next = make(value);
    const text = format === "rgb" ? `rgb(${next.r}, ${next.g}, ${next.b})` : `hsl(${next.h}, ${next.s}%, ${next.l}%)`;
    onCommit(text, format);
  };
  return (
    <div className={`grid gap-1.5 ${alpha ? "grid-cols-4" : "grid-cols-3"}`}>
      {channels.map(([name, value, max, make]) => (
        <label key={name} className="block">
          <input
            aria-label={channelNames[name]}
            inputMode="numeric"
            value={value}
            onChange={(event) => commitChannel(make, event.target.value, max)}
            className={`${fieldClass} text-center`}
          />
          <span className="mt-1 block text-center text-[10px] font-bold text-white/35">{name}</span>
        </label>
      ))}
      {alpha ? (
        <label className="block">
          <input
            aria-label={t("Opacity percent")}
            inputMode="numeric"
            value={a}
            onChange={(event) => {
              const number = Number(event.target.value);
              if (event.target.value === "" || !Number.isFinite(number)) return;
              onCommit(null, null, Math.min(100, Math.max(0, Math.round(number))) / 100);
            }}
            className={`${fieldClass} text-center`}
          />
          <span className="mt-1 block text-center text-[10px] font-bold text-white/35">A%</span>
        </label>
      ) : null}
    </div>
  );
}

export function ColorPickerPanel({ value, onChange, alpha = false, hexOnly = false, defaultValue, recentKey = "default", label, onClose, labelId }) {
  const t = useT();
  const name = label || t("Color");
  const formatOf = useCallback((text) => (hexOnly ? "hex" : colorFormat(text)), [hexOnly]);
  const [hsva, setHsva] = useState(() => hsvaFrom(value, defaultValue));
  const [format, setFormat] = useState(() => colorFormat(value));
  const [recent] = useState(() => (typeof window === "undefined" ? [] : readRecent(window.localStorage, recentKey)));
  const [copied, setCopied] = useState("");
  const current = useRef(value);
  const svRef = useRef(null);

  const [synced, setSynced] = useState(value);
  if (value !== synced) {
    setSynced(value);
    if (!sameColor(value, outputColor(hsva, { format: colorFormat(value), alpha }))) {
      const next = hsvaFrom(value, defaultValue);
      if (next.s === 0 || next.v === 0) next.h = hsva.h;
      setHsva(next);
    }
  }

  useEffect(() => {
    current.current = value;
  }, [value]);

  useEffect(() => {
    svRef.current?.focus({ preventScroll: true });
  }, []);

  const emit = useCallback(
    (next) => {
      setHsva(next);
      const out = outputColor(next, { format: formatOf(current.current), alpha });
      current.current = out;
      onChange(out);
    },
    [alpha, onChange, formatOf]
  );

  useEffect(() => {
    const opened = current.current;
    return () => {
      if (typeof window === "undefined" || !parseColor(current.current) || sameColor(current.current, opened)) return;
      writeRecent(window.localStorage, recentKey, pushRecent(readRecent(window.localStorage, recentKey), current.current));
    };
  }, [recentKey]);

  const onSv = useDrag(
    useCallback(
      (event, rect) => {
        const { s, v } = pointToSv(rect, event.clientX, event.clientY);
        setHsva((previous) => {
          const next = { ...previous, s, v };
          const out = outputColor(next, { format: formatOf(current.current), alpha });
          current.current = out;
          onChange(out);
          return next;
        });
      },
      [alpha, onChange, formatOf]
    )
  );
  const onHue = useDrag(
    useCallback(
      (event, rect) => {
        const h = Math.min(359, Math.round(pointToRatio(rect, event.clientX) * 360));
        setHsva((previous) => {
          const next = { ...previous, h };
          const out = outputColor(next, { format: formatOf(current.current), alpha });
          current.current = out;
          onChange(out);
          return next;
        });
      },
      [alpha, onChange, formatOf]
    )
  );
  const onAlpha = useDrag(
    useCallback(
      (event, rect) => {
        const a = Math.round(pointToRatio(rect, event.clientX) * 100) / 100;
        setHsva((previous) => {
          const next = { ...previous, a };
          const out = outputColor(next, { format: formatOf(current.current), alpha: true });
          current.current = out;
          onChange(out);
          return next;
        });
      },
      [onChange, formatOf]
    )
  );

  const keys = (target) => (event) => {
    const next = keyStep(hsva, target, event.key, { shift: event.shiftKey });
    if (!next) return;
    event.preventDefault();
    emit(next);
  };

  const rgb = hsvToRgb(hsva);
  const hue = `hsl(${hsva.h}, 100%, 50%)`;
  const solid = formatColor({ ...rgb, a: 1 }, "hex", { alpha: false });
  const shown = formatColor({ ...rgb, a: alpha ? hsva.a : 1 }, "hex", { alpha });

  async function copy() {
    let ok = false;
    try {
      await navigator.clipboard.writeText(shown);
      ok = true;
    } catch {
      ok = false;
    }
    setCopied(ok ? t("Copied {color}", { color: shown }) : t("Your browser blocked the clipboard."));
    setTimeout(() => setCopied(""), 1600);
  }

  async function pick() {
    try {
      const result = await new window.EyeDropper().open();
      if (result?.sRGBHex) emit({ ...hsvaFrom(result.sRGBHex), a: hsva.a });
    } catch {
      return;
    }
  }

  const canPick = typeof window !== "undefined" && "EyeDropper" in window;

  return (
    <div className="flex flex-col gap-3" onKeyDown={(event) => event.key === "Escape" && onClose?.()}>
      <div
        ref={svRef}
        role="slider"
        tabIndex={0}
        aria-label={t("{label}: saturation and brightness", { label: name })}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(hsva.s)}
        aria-valuetext={t("Saturation {saturation}%, brightness {brightness}%", { saturation: Math.round(hsva.s), brightness: Math.round(hsva.v) })}
        onPointerDown={onSv}
        onKeyDown={keys("sv")}
        className="relative h-36 w-full cursor-crosshair touch-none select-none rounded-xl outline-none ring-offset-2 ring-offset-[#111114] focus-visible:ring-2 focus-visible:ring-[var(--picker-accent,#a855f7)]"
        style={{ background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, ${hue})` }}
      >
        <span
          className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.45),0_2px_6px_rgba(0,0,0,0.5)]"
          style={{ left: `${hsva.s}%`, top: `${100 - hsva.v}%`, background: solid }}
        />
      </div>

      <div
        role="slider"
        tabIndex={0}
        aria-label={t("{label}: hue", { label: name })}
        aria-valuemin={0}
        aria-valuemax={359}
        aria-valuenow={Math.round(hsva.h)}
        aria-valuetext={t("Hue {degrees}°", { degrees: Math.round(hsva.h) })}
        onPointerDown={onHue}
        onKeyDown={keys("hue")}
        className="relative h-3 w-full cursor-pointer touch-none select-none rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[var(--picker-accent,#a855f7)] focus-visible:ring-offset-2 focus-visible:ring-offset-[#111114]"
        style={{ background: "linear-gradient(to right,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)" }}
      >
        <span
          className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.45)]"
          style={{ left: `${(hsva.h / 359) * 100}%`, background: hue }}
        />
      </div>

      {alpha ? (
        <div
          role="slider"
          tabIndex={0}
          aria-label={t("{label}: opacity", { label: name })}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(hsva.a * 100)}
          aria-valuetext={t("Opacity {percent}%", { percent: Math.round(hsva.a * 100) })}
          onPointerDown={onAlpha}
          onKeyDown={keys("alpha")}
          className="relative h-3 w-full cursor-pointer touch-none select-none rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[var(--picker-accent,#a855f7)] focus-visible:ring-offset-2 focus-visible:ring-offset-[#111114]"
          style={{ background: `linear-gradient(to right, transparent, ${solid}), ${CHECKER}` }}
        >
          <span
            className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.45)]"
            style={{ left: `${hsva.a * 100}%`, background: shown }}
          />
        </div>
      ) : null}

      <div className="flex items-center gap-2">
        <Swatch color={shown} className="h-8 w-8 shrink-0 rounded-lg border border-white/15" />
        <div role="radiogroup" aria-label={t("Color format")} className="flex flex-1 rounded-lg border border-white/10 bg-white/5 p-0.5">
          {FORMATS.map((item) => (
            <button
              key={item}
              type="button"
              role="radio"
              aria-checked={format === item}
              onClick={() => setFormat(item)}
              className={`flex-1 cursor-pointer rounded-md px-1.5 py-1 font-mono text-[10px] font-bold uppercase outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-[var(--picker-accent,#a855f7)]/60 ${
                format === item ? "bg-[#611aa8] text-white" : "text-white/50 hover:text-white"
              }`}
            >
              {item}
            </button>
          ))}
        </div>
      </div>

      <ChannelInputs
        hsva={hsva}
        format={format}
        alpha={alpha}
        labelId={labelId}
        onCommit={(text, kind, nextAlpha) => {
          if (text === null) return emit({ ...hsva, a: nextAlpha });
          const result = commitText(text, { format: hexOnly ? "hex" : kind, alpha });
          if (result.value) {
            const next = hsvaFrom(result.value);
            if (next.s === 0 || next.v === 0) next.h = hsva.h;
            if (!alpha) next.a = 1;
            setHsva(next);
            current.current = result.value;
            onChange(result.value);
          }
        }}
      />

      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={copy} className={toolClass}>
          {t("Copy HEX")}
        </button>
        {canPick ? (
          <button type="button" onClick={pick} className={toolClass}>
            {t("Pick from screen")}
          </button>
        ) : null}
        {defaultValue ? (
          <button
            type="button"
            disabled={sameColor(value, defaultValue)}
            onClick={() => {
              setHsva(hsvaFrom(defaultValue));
              current.current = defaultValue;
              onChange(defaultValue);
            }}
            className={toolClass}
          >
            {t("Reset")}
          </button>
        ) : null}
        <span role="status" aria-live="polite" className="text-[11px] font-medium text-emerald-400">
          {copied}
        </span>
      </div>

      {recent.length ? (
        <div>
          <p className="mb-1.5 font-mono text-[10px] tracking-[0.3em] text-white/35">{t("RECENT")}</p>
          <div className="flex flex-wrap gap-1.5">
            {recent.map((item) => (
              <button
                key={item}
                type="button"
                aria-label={t("Use recent color {color}", { color: item })}
                title={item}
                onClick={() => {
                  const next = hsvaFrom(item);
                  if (!alpha) next.a = 1;
                  emit(next);
                }}
                className="h-6 w-6 cursor-pointer rounded-md outline-none ring-1 ring-white/15 transition-transform [@media(pointer:coarse)]:h-8 [@media(pointer:coarse)]:w-8 duration-150 hover:scale-110 focus-visible:ring-2 focus-visible:ring-[var(--picker-accent,#a855f7)] motion-reduce:transition-none"
              >
                <Swatch color={item} className="h-full w-full rounded-md" />
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function usePopoverPosition(open, anchor, panel) {
  const [style, setStyle] = useState(null);
  useLayoutEffect(() => {
    if (!open) return undefined;
    const place = () => {
      const trigger = anchor.current;
      const box = panel.current;
      if (!trigger || !box) return;
      const rect = trigger.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (vw < 480) {
        setStyle({ position: "fixed", left: 8, right: 8, bottom: 8, top: "auto", width: "auto" });
        return;
      }
      const height = box.offsetHeight;
      const below = vh - rect.bottom - GAP;
      const top = below >= height || below >= rect.top ? rect.bottom + GAP : Math.max(GAP, rect.top - GAP - height);
      const left = Math.min(Math.max(GAP, rect.left), vw - PANEL_WIDTH - GAP);
      setStyle({ position: "fixed", top: Math.min(top, vh - height - GAP), left, width: PANEL_WIDTH });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, anchor, panel]);
  return style;
}

export default function ColorPicker({
  label,
  value,
  onChange,
  defaultValue,
  placeholder,
  alpha = false,
  disabled = false,
  error,
  hint,
  contrastWith,
  contrastLabel,
  contrastMin = 4.5,
  recentKey = "default",
  compact = false,
  hexOnly = false,
}) {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(null);
  const trigger = useRef(null);
  const panel = useRef(null);
  const wrapper = useRef(null);
  const style = usePopoverPosition(open, trigger, panel);
  const effective = value || placeholder || defaultValue || "";
  const parsed = parseColor(effective);
  const display = parsed ? formatColor(parsed, "hex", { alpha }) : "";
  const ratio = contrastWith && parsed ? contrast(contrastWith, effective) : null;
  const name = label || t("Color");
  const invalidDraft = draft !== null && draft.trim() !== "" && !parseColor(draft);

  useEffect(() => {
    if (!open) return undefined;
    const outside = (event) => {
      if (panel.current?.contains(event.target) || wrapper.current?.contains(event.target)) return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [open]);

  const close = useCallback(() => {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div ref={wrapper}>
      {label ? (
        <label htmlFor={id} className="mb-1.5 block text-xs font-bold text-white/60">
          {label}
        </label>
      ) : null}
      <div className="flex items-center gap-2">
        <button
          ref={trigger}
          type="button"
          disabled={disabled}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={t("{label}: {color}. Open color picker", { label: name, color: display || t("not set") })}
          onClick={() => setOpen((state) => !state)}
          className={`group relative shrink-0 cursor-pointer rounded-lg p-0.5 outline-none ring-1 ring-white/15 transition-[box-shadow,transform] duration-150 hover:ring-white/35 focus-visible:ring-2 focus-visible:ring-[var(--picker-accent,#a855f7)] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none ${
            open ? "ring-2 ring-[var(--picker-accent,#a855f7)]" : ""
          }`}
        >
          {/* 36px with a mouse, 44px on a touch screen (40px here plus the padding), the size of the field beside it. */}
          <Swatch color={effective || "transparent"} className={`${compact ? "h-7 w-7" : "h-8 w-8"} rounded-md [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:w-10`} />
        </button>
        <input
          id={id}
          value={draft ?? value ?? ""}
          placeholder={placeholder ?? defaultValue ?? ""}
          disabled={disabled}
          spellCheck={false}
          maxLength={64}
          aria-invalid={Boolean(error) || invalidDraft}
          aria-describedby={`${id}-help`}
          onChange={(event) => {
            setDraft(event.target.value);
            const text = event.target.value.trim();
            if (text === "") return onChange("");
            const candidate = /^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(text) ? `#${text}` : text;
            const color = parseColor(candidate);
            if (!color) return;
            if (hexOnly || (!alpha && (color.a ?? 1) < 1)) return onChange(formatColor(color, hexOnly ? "hex" : colorFormat(candidate), { alpha }));
            onChange(candidate);
          }}
          onBlur={() => setDraft(null)}
          className="w-full min-w-0 rounded-xl border border-white/10 bg-white/5 px-3 py-2 font-mono text-sm font-medium text-white outline-none transition-colors duration-200 placeholder:text-white/25 focus:border-[var(--picker-accent,#a855f7)] focus:ring-2 focus:ring-[var(--picker-accent,#a855f7)]/20 disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-red-500/60"
        />
        {defaultValue && value && !sameColor(value, defaultValue) ? (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange(defaultValue)}
            title={t("Reset to default")}
            aria-label={t("Reset {label}", { label: name })}
            className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-lg border border-white/10 text-xs text-white/45 outline-none transition-colors duration-200 hover:border-purple-500/40 hover:text-white focus-visible:ring-2 focus-visible:ring-[var(--picker-accent,#a855f7)]"
          >
            <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3.2 7.5a5 5 0 1 0 1.6-3.7" />
              <path d="M3 2.5v3h3" />
            </svg>
          </button>
        ) : null}
      </div>
      <div id={`${id}-help`} className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium">
        {ratio !== null ? (
          <span className={ratio >= contrastMin ? "text-emerald-400/90" : "text-amber-400"}>
            {contrastLabel ?? t("Contrast with text")}: {ratio.toFixed(2)}:1 {ratio >= contrastMin ? "" : t("(below {min}:1)", { min: contrastMin })}
          </span>
        ) : null}
        {invalidDraft ? <span className="text-red-400">{t("Use #rrggbb, rgb() or hsl()")}</span> : null}
        {error ? (
          <span role="alert" className="text-red-400">
            {error}
          </span>
        ) : null}
        {hint && !error && !invalidDraft ? <span className="text-white/30">{hint}</span> : null}
      </div>
      {open && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={panel}
              role="dialog"
              aria-label={t("{label}: color picker", { label: name })}
              className="z-[2147483600] rounded-2xl border border-white/10 bg-[#111114] p-3 shadow-[0_24px_64px_rgba(0,0,0,0.6)] [animation:qs-picker-in_140ms_ease-out] motion-reduce:[animation:none]"
              style={style ?? { position: "fixed", top: -9999, left: -9999, width: PANEL_WIDTH }}
            >
              <ColorPickerPanel
                value={value || defaultValue || placeholder || "#000000"}
                onChange={onChange}
                alpha={alpha}
                hexOnly={hexOnly}
                defaultValue={defaultValue}
                recentKey={recentKey}
                label={label}
                labelId={id}
                onClose={close}
              />
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
