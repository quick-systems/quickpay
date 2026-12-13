"use client";

import { useCallback, useEffect, useId, useReducer, useState } from "react";

import { Button, Spinner } from "@/components/ui/controls";
import { panelClass, segmentClass, segmentGroupClass } from "@/components/ui/styles";
import { createHistory, editHistory, getPath, isDirty, markSaved, redoHistory, replaceHistory, undoHistory } from "@/lib/editor-history";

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
    throw error;
  }
  return data;
}

function HistoryIcon({ redo = false }) {
  return (
    <svg viewBox="0 0 16 16" className={`h-3.5 w-3.5 ${redo ? "-scale-x-100" : ""}`} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M5.5 3 2.5 6l3 3M2.5 6h7a4 4 0 0 1 0 8H7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function EditorToolbar({ editor, status, busy, onSave, onPublish, onReset, publishedAt }) {
  const label = busy === "publish" ? "Publishing..." : busy === "save" ? "Saving draft..." : editor.dirty ? "Unsaved changes" : status;
  return (
    <div className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0d0d0f]/95 px-4 py-3 backdrop-blur">
      <div className="flex min-w-0 items-center gap-3">
        <span
          className={`h-2 w-2 shrink-0 rounded-full ${editor.dirty ? "bg-amber-400" : status === "Published" ? "bg-emerald-400" : "bg-white/30"}`}
          aria-hidden="true"
        />
        <p className="truncate text-sm font-bold text-white" role="status" aria-live="polite">
          {label}
        </p>
        {publishedAt ? <span className="hidden text-xs font-medium text-white/40 sm:inline">Live since {new Date(publishedAt).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</span> : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="ghost" onClick={editor.undo} disabled={!editor.canUndo || Boolean(busy)} aria-label="Undo" title="Undo (Ctrl+Z)">
          <HistoryIcon />
          Undo
        </Button>
        <Button size="sm" variant="ghost" onClick={editor.redo} disabled={!editor.canRedo || Boolean(busy)} aria-label="Redo" title="Redo (Ctrl+Shift+Z)">
          <HistoryIcon redo />
          Redo
        </Button>
        <Button size="sm" variant="dangerGhost" onClick={onReset} disabled={Boolean(busy)}>
          Reset all
        </Button>
        <Button size="sm" onClick={onSave} busy={busy === "save"} disabled={Boolean(busy) || !editor.dirty}>
          Save draft
        </Button>
        <Button size="sm" variant="primary" onClick={onPublish} busy={busy === "publish"} disabled={Boolean(busy)}>
          Publish
        </Button>
      </div>
    </div>
  );
}

export function EditorSection({ title, description, children, defaultOpen = true }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <section className="border-b border-white/10 last:border-b-0">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((state) => !state)}
          className="flex w-full cursor-pointer items-center justify-between gap-3 px-5 py-4 text-left outline-none transition-colors duration-150 hover:bg-white/[0.03] focus-visible:bg-white/[0.05]"
        >
          <span>
            <span className="block text-sm font-bold text-white">{title}</span>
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
  if (!visible) return null;
  return (
    <button
      type="button"
      onClick={onReset}
      aria-label={`Reset ${label}`}
      title="Reset to default"
      className="cursor-pointer rounded-md px-1.5 text-xs text-white/35 outline-none transition-colors duration-150 hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/60"
    >
      ↺
    </button>
  );
}

export function Choice({ label, value, options, onChange, defaultValue, hint }) {
  const id = useId();
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span id={id} className="text-xs font-bold text-white/60">
          {label}
        </span>
        <ResetField label={label} visible={defaultValue !== undefined && value !== defaultValue} onReset={() => onChange(defaultValue)} />
      </div>
      <div role="radiogroup" aria-labelledby={id} className={`${segmentGroupClass} flex-wrap`}>
        {options.map((option) => {
          const item = typeof option === "object" ? option : { value: option, label: String(option) };
          const active = item.value === value;
          return (
            <button
              key={String(item.value)}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(item.value)}
              className={`${segmentClass(active)} min-w-0 flex-1 capitalize`}
            >
              {item.label.replace(/_/g, " ")}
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
        <label htmlFor={id} className="text-xs font-bold text-white/60">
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
        className={`w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm font-medium text-white outline-none transition-colors duration-200 placeholder:text-white/25 hover:border-white/20 focus:border-[#b66dff]/60 focus:ring-2 focus:ring-[#b66dff]/20 aria-[invalid=true]:border-red-500/60 ${multiline ? "resize-y" : ""}`}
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
        <label htmlFor={id} className="text-xs font-bold text-white/60">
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
            className={`group flex cursor-pointer flex-col gap-2 rounded-xl border p-3 text-left outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-[#b66dff]/60 ${
              active ? "border-[#b66dff]/70 bg-[#b66dff]/[0.08]" : "border-white/10 bg-white/[0.02] hover:border-white/25"
            }`}
          >
            <span className="flex h-6 overflow-hidden rounded-md ring-1 ring-white/10" aria-hidden="true">
              {swatches(preset).map((color, index) => (
                <span key={`${color}-${index}`} className="flex-1" style={{ background: color }} />
              ))}
            </span>
            <span className="text-sm font-bold text-white">{preset.name}</span>
            <span className="text-[11px] font-medium leading-snug text-white/40">{preset.description}</span>
          </button>
        );
      })}
    </div>
  );
}

export function VariantsPanel({ variants, onSave, onApply, onDelete, busy, max }) {
  const [name, setName] = useState("");
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        <input
          value={name}
          maxLength={40}
          onChange={(event) => setName(event.target.value)}
          placeholder="Variant name"
          aria-label="Variant name"
          className="w-full min-w-0 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm font-medium text-white outline-none transition-colors duration-200 placeholder:text-white/25 focus:border-[#b66dff]/60"
        />
        <Button
          size="sm"
          disabled={!name.trim() || variants.length >= max || Boolean(busy)}
          busy={busy === "variant"}
          onClick={async () => {
            if (await onSave(name.trim())) setName("");
          }}
        >
          Save variant
        </Button>
      </div>
      {variants.length ? (
        <ul className="flex flex-col gap-1.5">
          {variants.map((variant) => (
            <li key={variant.id} className="flex items-center justify-between gap-2 rounded-xl border border-white/10 px-3 py-2">
              <span className="min-w-0 truncate text-sm font-semibold text-white">{variant.name}</span>
              <span className="flex shrink-0 gap-1">
                <Button size="sm" variant="ghost" onClick={() => onApply(variant)}>
                  Apply
                </Button>
                <Button size="sm" variant="dangerGhost" disabled={Boolean(busy)} onClick={() => onDelete(variant)}>
                  Delete
                </Button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs font-medium text-white/35">Save the current look as a variant to come back to it later. Up to {max} variants.</p>
      )}
    </div>
  );
}

export function DeviceToggle({ device, onChange }) {
  return (
    <div role="radiogroup" aria-label="Preview size" className={segmentGroupClass}>
      {[
        ["desktop", "Desktop"],
        ["mobile", "Mobile"],
      ].map(([value, label]) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={device === value}
          onClick={() => onChange(value)}
          className={segmentClass(device === value)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function SavedBanner({ message }) {
  if (!message) return null;
  return (
    <p role="status" className="flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-400/[0.07] px-4 py-2.5 text-sm font-semibold text-emerald-300 [animation:qs-picker-in_160ms_ease-out] motion-reduce:[animation:none]">
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
        <path d="m4 8.5 2.5 2.5L12 5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {message}
    </p>
  );
}

export function ErrorBanner({ message, errors = [] }) {
  if (!message) return null;
  return (
    <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm font-medium text-red-300">
      <p className="font-semibold">{message}</p>
      {errors.length > 1 ? (
        <ul className="mt-1 list-disc pl-5 text-xs">
          {errors.slice(0, 6).map((item) => (
            <li key={`${item.path}-${item.message}`}>{item.message}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function LoadingPanel() {
  return (
    <div className={`flex items-center justify-center gap-2 ${panelClass} p-10 text-sm font-medium text-white/45`} aria-busy="true">
      <Spinner /> Loading editor...
    </div>
  );
}
