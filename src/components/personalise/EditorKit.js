"use client";

import { useCallback, useEffect, useId, useReducer, useState } from "react";

import { Button, Spinner } from "@/components/ui/controls";
import { panelClass, segmentClass, segmentGroupClass } from "@/components/ui/styles";
import { createHistory, editHistory, getPath, isDirty, markSaved, redoHistory, replaceHistory, undoHistory } from "@/lib/editor-history";
import { useT } from "@/components/i18n/I18nProvider";
import { msg } from "@/lib/i18n";

function reducer(state, action) {
  if (action.type === "edit") return editHistory(state, action.path, action.value);
  if (action.type === "replace") return replaceHistory(state, action.value);
  if (action.type === "undo") return undoHistory(state);
  if (action.type === "redo") return redoHistory(state);
  if (action.type === "saved") return markSaved(state, action.value);
  if (action.type === "load") return createHistory(action.value);
  return state;
}

export function useThemeEditor(initial) {
  const [history, dispatch] = useReducer(reducer, initial, createHistory);
  const set = useCallback((path, value) => dispatch({ type: "edit", path, value }), []);
  const replace = useCallback((value) => dispatch({ type: "replace", value }), []);
  const undo = useCallback(() => dispatch({ type: "undo" }), []);
  const redo = useCallback(() => dispatch({ type: "redo" }), []);
  const saved = useCallback((value) => dispatch({ type: "saved", value }), []);
  const dirty = isDirty(history);

  useEffect(() => {
    const keys = (event) => {
      const mod = event.metaKey || event.ctrlKey;
      if (!mod || event.key.toLowerCase() !== "z") return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [undo, redo]);

  useEffect(() => {
    if (!dirty) return undefined;
    const leave = (event) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, [dirty]);

  return {
    value: history.present,
    get: (path) => getPath(history.present, path),
    set,
    replace,
    undo,
    redo,
    saved,
    dirty,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
  };
}

export async function postJson(url, body) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    const error = new Error(typeof data.message === "string" ? data.message : `Request failed (${res.status})`);
    error.errors = Array.isArray(data.errors) ? data.errors : [];
    error.status = res.status;
    error.fromServer = typeof data.message === "string";
    throw error;
  }
  return data;
}

export function useFailureText() {
  const t = useT();
  return (error) =>
    error?.fromServer ? t.api(error.message) : error?.status ? t("Request failed ({status})", { status: error.status }) : error?.message;
}

function HistoryIcon({ redo = false }) {
  return (
    <svg viewBox="0 0 16 16" className={`h-3.5 w-3.5 ${redo ? "-scale-x-100" : ""}`} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M5.5 3 2.5 6l3 3M2.5 6h7a4 4 0 0 1 0 8H7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function EditorToolbar({ editor, status, busy, onSave, onPublish, onReset, publishedAt }) {
  const t = useT();
  const label = busy === "publish" ? t("Publishing...") : busy === "save" ? t("Saving draft...") : editor.dirty ? t("Unsaved changes") : t(status);
  return (
    <div className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 rounded-qp-panel border border-qp-line bg-qp-surface/95 px-4 py-3 backdrop-blur">
      <div className="flex min-w-0 items-center gap-3">
        <span
          className={`h-2 w-2 shrink-0 rounded-full ${editor.dirty ? "bg-amber-400" : status === "Published" ? "bg-emerald-400" : "bg-white/30"}`}
          aria-hidden="true"
        />
        <p className="truncate text-sm font-semibold text-white" role="status" aria-live="polite">
          {label}
        </p>
        {publishedAt ? <span className="hidden text-xs font-medium text-white/40 sm:inline">{t("Live since {date}", { date: t.date(publishedAt, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) })}</span> : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="ghost" onClick={editor.undo} disabled={!editor.canUndo || Boolean(busy)} aria-label={t("Undo")} title={t("Undo (Ctrl+Z)")}>
          <HistoryIcon />
          {t("Undo")}
        </Button>
        <Button size="sm" variant="ghost" onClick={editor.redo} disabled={!editor.canRedo || Boolean(busy)} aria-label={t("Redo")} title={t("Redo (Ctrl+Shift+Z)")}>
          <HistoryIcon redo />
          {t("Redo")}
        </Button>
        <Button size="sm" variant="dangerGhost" onClick={onReset} disabled={Boolean(busy)}>
          {t("Reset all")}
        </Button>
        <Button size="sm" onClick={onSave} busy={busy === "save"} disabled={Boolean(busy) || !editor.dirty}>
          {t("Save draft")}
        </Button>
        <Button size="sm" variant="primary" onClick={onPublish} busy={busy === "publish"} disabled={Boolean(busy)}>
          {t("Publish")}
        </Button>
      </div>
    </div>
  );
}

export function EditorSection({ title, description, children, defaultOpen = true }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <section className="border-b border-qp-line last:border-b-0">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((state) => !state)}
          className="flex w-full cursor-pointer items-center justify-between gap-3 px-5 py-4 text-left outline-none transition-colors duration-150 hover:bg-white/[0.03] focus-visible:bg-white/[0.05]"
        >
          <span>
            <span className="block text-sm font-semibold text-white">{title}</span>
            {description ? <span className="mt-0.5 block text-xs font-medium text-white/40">{description}</span> : null}
          </span>
          <span className={`text-xs text-white/40 transition-transform duration-200 motion-reduce:transition-none ${open ? "rotate-180" : ""}`} aria-hidden="true">
            ▾
          </span>
        </button>
      </h3>
      <div id={id} hidden={!open} className="flex flex-col gap-4 px-5 pb-5">
        {children}
      </div>
    </section>
  );
}

function ResetField({ onReset, label, visible }) {
  const t = useT();
  if (!visible) return null;
  return (
    <button
      type="button"
      onClick={onReset}
      aria-label={t("Reset {label}", { label })}
      title={t("Reset to default")}
      className="cursor-pointer rounded-md px-1.5 text-xs text-white/35 outline-none transition-colors duration-150 hover:text-white focus-visible:ring-2 focus-visible:ring-qp-accent/60"
    >
      ↺
    </button>
  );
}

export function Choice({ label, value, options, onChange, defaultValue, hint }) {
  const t = useT();
  const id = useId();
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span id={id} className="text-xs font-semibold text-white/60">
          {label}
        </span>
        <ResetField label={label} visible={defaultValue !== undefined && value !== defaultValue} onReset={() => onChange(defaultValue)} />
      </div>
      <div role="radiogroup" aria-labelledby={id} className={`${segmentGroupClass} flex-wrap`}>
        {options.map((option) => {
          const item = typeof option === "object" ? option : { value: option, label: String(option) };
          const active = item.value === value;
          const text = item.label.replace(/_/g, " ");
          const raw = t.lang !== "pl" || item.label === String(item.value);
          return (
            <button
              key={String(item.value)}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(item.value)}
              className={`${segmentClass(active)} min-w-0 flex-1${raw ? " capitalize" : ""}`}
            >
              {raw ? text : text.charAt(0).toUpperCase() + text.slice(1)}
            </button>
          );
        })}
      </div>
      {hint ? <p className="mt-1.5 text-xs font-medium text-white/40">{hint}</p> : null}
    </div>
  );
}

export function TextSetting({ label, value, onChange, maxLength, placeholder, defaultValue, multiline = false, hint, error }) {
  const id = useId();
  const Tag = multiline ? "textarea" : "input";
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-xs font-semibold text-white/60">
          {label}
        </label>
        <span className="flex items-center gap-1">
          {maxLength ? (
            <span className={`font-mono text-[10px] ${String(value ?? "").length > maxLength * 0.9 ? "text-amber-400" : "text-white/25"}`}>
              {String(value ?? "").length}/{maxLength}
            </span>
          ) : null}
          <ResetField label={label} visible={defaultValue !== undefined && value !== defaultValue} onReset={() => onChange(defaultValue)} />
        </span>
      </div>
      <Tag
        id={id}
        value={value ?? ""}
        maxLength={maxLength}
        placeholder={placeholder}
        rows={multiline ? 3 : undefined}
        aria-invalid={Boolean(error)}
        onChange={(event) => onChange(event.target.value)}
        className={`w-full rounded-qp-control border border-qp-line bg-white/5 px-3 py-2 text-sm font-medium text-white outline-none transition-colors duration-200 placeholder:text-white/25 hover:border-white/20 focus:border-qp-accent/60 focus:ring-2 focus:ring-qp-accent/20 aria-[invalid=true]:border-red-500/60 ${multiline ? "resize-y" : ""}`}
      />
      {error ? (
        <p role="alert" className="mt-1.5 text-[11px] font-medium text-red-400">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-xs font-medium text-white/40">{hint}</p>
      ) : null}
    </div>
  );
}

export function SliderSetting({ label, value, min, max, step = 1, unit = "px", onChange, defaultValue }) {
  const id = useId();
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-xs font-semibold text-white/60">
          {label}
        </label>
        <span className="flex items-center gap-1">
          <span className="font-mono text-xs text-white/70">
            {value}
            {unit}
          </span>
          <ResetField label={label} visible={defaultValue !== undefined && value !== defaultValue} onReset={() => onChange(defaultValue)} />
        </span>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} className="w-full" />
    </div>
  );
}

export function PresetGallery({ presets, activeId, onApply, swatches }) {
  const t = useT();
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {presets.map((preset) => {
        const active = preset.id === activeId;
        return (
          <button
            key={preset.id}
            type="button"
            onClick={() => onApply(preset)}
            aria-pressed={active}
            className={`group flex cursor-pointer flex-col gap-2 rounded-qp-control border p-3 text-left outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-qp-accent/60 ${
              active ? "border-qp-accent/70 bg-qp-accent/[0.08]" : "border-qp-line bg-white/[0.02] hover:border-white/25"
            }`}
          >
            <span className="flex h-6 overflow-hidden rounded-md ring-1 ring-white/10" aria-hidden="true">
              {swatches(preset).map((color, index) => (
                <span key={`${color}-${index}`} className="flex-1" style={{ background: color }} />
              ))}
            </span>
            <span className="text-sm font-semibold text-white">{preset.name}</span>
            <span className="text-[11px] font-medium leading-snug text-white/40">{t(preset.description)}</span>
          </button>
        );
      })}
    </div>
  );
}

export function VariantsPanel({ variants, onSave, onApply, onDelete, busy, max }) {
  const t = useT();
  const [name, setName] = useState("");
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        <input
          value={name}
          maxLength={40}
          onChange={(event) => setName(event.target.value)}
          placeholder={t("Variant name")}
          aria-label={t("Variant name")}
          className="w-full min-w-0 rounded-qp-control border border-qp-line bg-white/5 px-3 py-2 text-sm font-medium text-white outline-none transition-colors duration-200 placeholder:text-white/25 focus:border-qp-accent/60"
        />
        <Button
          size="sm"
          disabled={!name.trim() || variants.length >= max || Boolean(busy)}
          busy={busy === "variant"}
          onClick={async () => {
            if (await onSave(name.trim())) setName("");
          }}
        >
          {t("Save variant")}
        </Button>
      </div>
      {variants.length ? (
        <ul className="flex flex-col gap-1.5">
          {variants.map((variant) => (
            <li key={variant.id} className="flex items-center justify-between gap-2 rounded-qp-control border border-qp-line px-3 py-2">
              <span className="min-w-0 truncate text-sm font-semibold text-white">{variant.name}</span>
              <span className="flex shrink-0 gap-1">
                <Button size="sm" variant="ghost" onClick={() => onApply(variant)}>
                  {t("Apply")}
                </Button>
                <Button size="sm" variant="dangerGhost" disabled={Boolean(busy)} onClick={() => onDelete(variant)}>
                  {t("Delete")}
                </Button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs font-medium text-white/35">{t("Save the current look as a variant to come back to it later. Up to {max} variants.", { max })}</p>
      )}
    </div>
  );
}

const DEVICES = [
  ["desktop", msg("Desktop")],
  ["mobile", msg("Mobile")],
];

export function DeviceToggle({ device, onChange }) {
  const t = useT();
  return (
    <div role="radiogroup" aria-label={t("Preview size")} className={segmentGroupClass}>
      {DEVICES.map(([value, label]) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={device === value}
          onClick={() => onChange(value)}
          className={segmentClass(device === value)}
        >
          {t(label)}
        </button>
      ))}
    </div>
  );
}

export function SavedBanner({ message }) {
  if (!message) return null;
  return (
    <p role="status" className="flex items-center gap-2 rounded-qp-control border border-emerald-400/30 bg-emerald-400/[0.07] px-4 py-2.5 text-sm font-semibold text-emerald-300 [animation:qs-picker-in_160ms_ease-out] motion-reduce:[animation:none]">
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
        <path d="m4 8.5 2.5 2.5L12 5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {message}
    </p>
  );
}

export function ErrorBanner({ message, errors = [] }) {
  const t = useT();
  if (!message) return null;
  return (
    <div role="alert" className="rounded-qp-control border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm font-medium text-red-300">
      <p className="font-semibold">{message}</p>
      {errors.length > 1 ? (
        <ul className="mt-1 list-disc pl-5 text-xs">
          {errors.slice(0, 6).map((item) => (
            <li key={`${item.path}-${item.message}`}>{t.api(item.message)}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function LoadingPanel() {
  const t = useT();
  return (
    <div className={`flex items-center justify-center gap-2 ${panelClass} p-10 text-sm font-medium text-white/45`} aria-busy="true">
      <Spinner /> {t("Loading editor...")}
    </div>
  );
}
