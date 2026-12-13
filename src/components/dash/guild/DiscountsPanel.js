"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import Modal from "@/components/ui/Modal";
import { Badge, Button, EmptyState, Field, Switch, inputClass } from "@/components/ui/controls";
import { usePopup } from "@/components/PopupContext";
import { useToast } from "@/components/ToastContext";

const CODE_PATTERN = /^[A-Z0-9_-]{2,32}$/;
const READABLE = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function randomCode(length = 8) {
  const bytes = new Uint32Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (value) => READABLE[value % READABLE.length]).join("");
}

function codeError(code) {
  if (!code) return "Enter a code";
  if (code.length < 2) return "At least 2 characters";
  if (code.length > 32) return "At most 32 characters";
  if (!CODE_PATTERN.test(code)) return "Use letters, numbers, - or _ only";
  return null;
}

function percentError(value) {
  if (value === "") return "Enter a discount";
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1 || number > 100) return "Whole number from 1 to 100";
  return null;
}

function maxUsesError(value, usedCount = 0) {
  if (value === "") return null;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1) return "Whole number above 0, or leave empty";
  if (number < usedCount) return `Already used ${usedCount} ${usedCount === 1 ? "time" : "times"}, so the limit can't go lower`;
  return null;
}

const isUsedUp = (code) => code.maxUses !== null && code.maxUses !== undefined && code.usedCount >= code.maxUses;

function CopyButton({ value, label }) {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast("Could not copy", "Your browser blocked clipboard access.", { type: "error" });
    }
  };

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={copied ? "Copied" : label}
      title={copied ? "Copied" : label}
      className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-white/40 outline-none transition-colors duration-200 hover:bg-white/5 hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/50"
    >
      {copied ? (
        <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 text-emerald-300" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M4 10.5l4 4 8-9" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : (
        <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <rect x="7" y="7" width="10" height="10" rx="2" />
          <path d="M13 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2" strokeLinecap="round" />
        </svg>
      )}
    </button>
  );
}

function CreateForm({ guildId, onCreated }) {
  const { toast } = useToast();
  const [code, setCode] = useState("");
  const [percentOff, setPercentOff] = useState("");
  const [maxUses, setMaxUses] = useState("");
  const [touched, setTouched] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const errors = {
    code: codeError(code),
    percentOff: percentError(percentOff),
    maxUses: maxUsesError(maxUses),
  };
  const show = (field) => ((submitted || touched[field]) && errors[field]) || null;
  const blur = (field) => () => setTouched((prev) => ({ ...prev, [field]: true }));

  const submit = async (event) => {
    event.preventDefault();
    setSubmitted(true);
    setError(null);
    if (busy || errors.code || errors.percentOff || errors.maxUses) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/guilds/${guildId}/codes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, percentOff: Number(percentOff), maxUses: maxUses === "" ? null : Number(maxUses) }),
      });
      const body = await response.json().catch(() => ({ error: true }));
      if (body.error || !body.code) {
        setError(body.message || "Could not create the code.");
      } else {
        onCreated(body.code);
        setCode("");
        setPercentOff("");
        setMaxUses("");
        setTouched({});
        setSubmitted(false);
        toast("Code created", `${body.code.code} gives ${body.code.percentOff}% off.`, { type: "success" });
      }
    } catch {
      setError("Could not reach the server. Check your connection.");
    }
    setBusy(false);
  };

  return (
    <form onSubmit={submit} noValidate className="rounded-2xl border border-white/10 bg-[#0d0d0f] p-5 sm:p-6">
      <p className="font-mono text-[10px] tracking-[0.25em] text-white/40">NEW CODE</p>
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_7rem_9rem_auto] sm:items-start">
        <Field label="Code" error={show("code")}>
          {({ id, invalid }) => (
            <div className="flex gap-2">
              <input
                id={id}
                value={code}
                onChange={(event) => setCode(event.target.value.toUpperCase().replace(/\s/g, ""))}
                onBlur={blur("code")}
                aria-invalid={invalid}
                maxLength={32}
                placeholder="SUMMER20"
                autoComplete="off"
                spellCheck={false}
                className={`${inputClass} min-w-0 font-mono uppercase`}
              />
              <Button
                size="sm"
                variant="ghost"
                className="shrink-0 self-center"
                onClick={() => {
                  setCode(randomCode());
                  setTouched((prev) => ({ ...prev, code: true }));
                }}
              >
                Generate
              </Button>
            </div>
          )}
        </Field>
        <Field label="Percent off" error={show("percentOff")}>
          {({ id, invalid }) => (
            <div className="relative">
              <input
                id={id}
                value={percentOff}
                onChange={(event) => setPercentOff(event.target.value.replace(/[^0-9]/g, "").slice(0, 3))}
                onBlur={blur("percentOff")}
                aria-invalid={invalid}
                inputMode="numeric"
                placeholder="20"
                className={`${inputClass} pr-8`}
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-bold text-white/30">%</span>
            </div>
          )}
        </Field>
        <Field label="Max uses" optional error={show("maxUses")}>
          {({ id, invalid }) => (
            <input
              id={id}
              value={maxUses}
              onChange={(event) => setMaxUses(event.target.value.replace(/[^0-9]/g, "").slice(0, 7))}
              onBlur={blur("maxUses")}
              aria-invalid={invalid}
              inputMode="numeric"
              placeholder="Unlimited"
              className={inputClass}
            />
          )}
        </Field>
        <div className="flex flex-col gap-1.5">
          <span className="hidden text-sm font-bold sm:block" aria-hidden="true">
            &nbsp;
          </span>
          <Button type="submit" variant="primary" busy={busy}>
            Add
          </Button>
        </div>
      </div>
      {error && (
        <p className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-400" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

function EditModal({ code, onClose, onSaved }) {
  const [percentOff, setPercentOff] = useState(String(code.percentOff));
  const [maxUses, setMaxUses] = useState(code.maxUses === null || code.maxUses === undefined ? "" : String(code.maxUses));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const errors = { percentOff: percentError(percentOff), maxUses: maxUsesError(maxUses, code.usedCount) };

  const save = async (event) => {
    event?.preventDefault();
    if (busy || errors.percentOff || errors.maxUses) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/codes/${code.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ percentOff: Number(percentOff), maxUses: maxUses === "" ? null : Number(maxUses) }),
      });
      const body = await response.json().catch(() => ({ error: true }));
      if (body.error || !body.code) {
        setError(body.message || "Could not save the code.");
        setBusy(false);
        return;
      }
      setBusy(false);
      onSaved(body.code);
    } catch {
      setError("Could not reach the server. Check your connection.");
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      size="sm"
      title={`Edit ${code.code}`}
      description={`Used ${code.usedCount} ${code.usedCount === 1 ? "time" : "times"} so far.`}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save} busy={busy} disabled={Boolean(errors.percentOff || errors.maxUses)}>
            Save
          </Button>
        </>
      }
    >
      <form
        onSubmit={save}
        onKeyDown={(event) => {
          if (event.key === "Enter" && event.target.tagName === "INPUT") {
            event.preventDefault();
            save();
          }
        }}
        noValidate
        className="flex flex-col gap-4"
      >
        <Field label="Percent off" error={errors.percentOff}>
          {({ id, invalid }) => (
            <div className="relative">
              <input
                id={id}
                data-autofocus
                value={percentOff}
                onChange={(event) => setPercentOff(event.target.value.replace(/[^0-9]/g, "").slice(0, 3))}
                aria-invalid={invalid}
                inputMode="numeric"
                className={`${inputClass} pr-8`}
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-bold text-white/30">%</span>
            </div>
          )}
        </Field>
        <Field label="Max uses" optional error={errors.maxUses} hint="Leave empty for no limit.">
          {({ id, invalid }) => (
            <input
              id={id}
              value={maxUses}
              onChange={(event) => setMaxUses(event.target.value.replace(/[^0-9]/g, "").slice(0, 7))}
              aria-invalid={invalid}
              inputMode="numeric"
              placeholder="Unlimited"
              className={inputClass}
            />
          )}
        </Field>
        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-400" role="alert">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}

function Usage({ code }) {
  const limited = code.maxUses !== null && code.maxUses !== undefined;
  if (!limited) {
    return (
      <p className="text-xs font-medium text-white/40">
        {code.usedCount} used · no limit
      </p>
    );
  }
  const ratio = Math.min(1, code.maxUses > 0 ? code.usedCount / code.maxUses : 1);
  return (
    <div className="flex items-center gap-2">
      <p className="shrink-0 text-xs font-medium text-white/40">
        {code.usedCount} / {code.maxUses} used
      </p>
      <div
        className="h-1 w-20 overflow-hidden rounded-full bg-white/10"
        role="progressbar"
        aria-label="Uses"
        aria-valuemin={0}
        aria-valuemax={code.maxUses}
        aria-valuenow={Math.min(code.usedCount, code.maxUses)}
      >
        <div
          className={`h-full rounded-full ${ratio >= 1 ? "bg-white/30" : ratio >= 0.8 ? "bg-amber-300" : "bg-[#b66dff]"}`}
          style={{ width: `${ratio * 100}%` }}
        />
      </div>
    </div>
  );
}

export default function DiscountsPanel({ guildId, initialCodes }) {
  const router = useRouter();
  const { confirm } = usePopup();
  const { toast } = useToast();

  const [source, setSource] = useState(initialCodes);
  const [codes, setCodes] = useState(initialCodes ?? []);
  const [editing, setEditing] = useState(null);
  const [toggling, setToggling] = useState(() => new Set());

  if (initialCodes !== source) {
    setSource(initialCodes);
    setCodes(initialCodes ?? []);
  }

  const replace = (next) => setCodes((prev) => prev.map((c) => (c.id === next.id ? { ...c, ...next } : c)));

  const toggle = async (code, active) => {
    if (toggling.has(code.id)) return;
    setToggling((prev) => new Set(prev).add(code.id));
    replace({ id: code.id, active });
    try {
      const response = await fetch(`/api/codes/${code.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active }),
      });
      const body = await response.json().catch(() => ({ error: true }));
      if (body.error) {
        replace({ id: code.id, active: !active });
        toast("Could not update code", body.message || "Try again in a moment.", { type: "error" });
      } else {
        if (body.code) replace(body.code);
        toast(active ? "Code turned on" : "Code turned off", active ? `${code.code} works at checkout again.` : `${code.code} no longer works at checkout.`, {
          type: "success",
        });
        router.refresh();
      }
    } catch {
      replace({ id: code.id, active: !active });
      toast("Could not update code", "Check your connection and try again.", { type: "error" });
    }
    setToggling((prev) => {
      const next = new Set(prev);
      next.delete(code.id);
      return next;
    });
  };

  const remove = (code) =>
    confirm({
      title: "Delete this code?",
      description: (
        <>
          <b>{code.code}</b> stops working at checkout right away. This can&apos;t be undone.
        </>
      ),
      confirmText: "Delete code",
      cancelText: "Keep it",
      destructive: true,
      onConfirm: async () => {
        let body;
        try {
          const response = await fetch(`/api/codes/${code.id}`, { method: "DELETE" });
          body = await response.json().catch(() => ({ error: true }));
        } catch {
          throw new Error("Could not reach the server. Check your connection.");
        }
        if (body.error) throw new Error(body.message || "Could not delete the code.");
        setCodes((prev) => prev.filter((c) => c.id !== code.id));
        toast("Code deleted", `${code.code} no longer works.`);
        router.refresh();
      },
    });

  return (
    <div className="flex flex-col gap-4">
      <CreateForm
        guildId={guildId}
        onCreated={(created) => {
          setCodes((prev) => [created, ...prev.filter((c) => c.id !== created.id)]);
          router.refresh();
        }}
      />

      <p className="text-xs font-medium text-white/40">
        Buyers use <span className="font-mono text-white/70">/buy code:SUMMER20</span> in Discord.
      </p>

      {codes.length === 0 ? (
        <EmptyState title="No discount codes yet">Create a code above and share it with your members.</EmptyState>
      ) : (
        <ul className="grid grid-cols-1 gap-2">
          {codes.map((code) => {
            const usedUp = isUsedUp(code);
            const muted = !code.active || usedUp;
            return (
              <li
                key={code.id}
                className={`flex flex-col gap-3 rounded-2xl border bg-[#0d0d0f] p-4 transition-colors duration-200 sm:flex-row sm:items-center sm:justify-between sm:px-5 ${
                  muted ? "border-dashed border-white/10" : "border-white/10 hover:border-white/20"
                }`}
              >
                <div className={`flex min-w-0 flex-1 flex-col gap-1.5 ${muted ? "opacity-60" : ""}`}>
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="flex min-w-0 items-center gap-0.5">
                      <span className="truncate font-mono text-sm font-bold text-white">{code.code}</span>
                      <CopyButton value={code.code} label={`Copy ${code.code}`} />
                    </span>
                    <Badge tone="accent">-{code.percentOff}%</Badge>
                    {!code.active && <Badge>Off</Badge>}
                    {code.active && usedUp && <Badge tone="warning">Used up</Badge>}
                  </div>
                  <Usage code={code} />
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Switch
                    size="sm"
                    on={code.active}
                    disabled={toggling.has(code.id)}
                    onChange={(next) => toggle(code, next)}
                    label={code.active ? `Turn off ${code.code}` : `Turn on ${code.code}`}
                  />
                  <Button size="sm" onClick={() => setEditing(code)}>
                    Edit
                  </Button>
                  <Button size="sm" variant="dangerGhost" onClick={() => remove(code)}>
                    Delete
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {editing && (
        <EditModal
          key={editing.id}
          code={codes.find((c) => c.id === editing.id) ?? editing}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            replace(saved);
            setEditing(null);
            toast("Code updated", `${saved.code} now gives ${saved.percentOff}% off.`, { type: "success" });
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
