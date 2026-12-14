"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import Modal from "@/components/ui/Modal";
import { Badge, Button, CopyButton, EmptyState, Field, Switch, inputClass } from "@/components/ui/controls";
import { usePopup } from "@/components/PopupContext";
import { useToast } from "@/components/ToastContext";
import { useT } from "@/components/i18n/I18nProvider";

const CODE_PATTERN = /^[A-Z0-9_-]{2,32}$/;
const READABLE = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function randomCode(length = 8) {
  const bytes = new Uint32Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (value) => READABLE[value % READABLE.length]).join("");
}

function codeError(code, t) {
  if (!code) return t("Enter a code");
  if (code.length < 2) return t("At least 2 characters");
  if (code.length > 32) return t("At most 32 characters");
  if (!CODE_PATTERN.test(code)) return t("Use letters, numbers, - or _ only");
  return null;
}

function percentError(value, t) {
  if (value === "") return t("Enter a discount");
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1 || number > 100) return t("Whole number from 1 to 100");
  return null;
}

function maxUsesError(value, t, usedCount = 0) {
  if (value === "") return null;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1) return t("Whole number above 0, or leave empty");
  if (number < usedCount) return t.n(usedCount, "Already used {count} time, so the limit can't go lower", "Already used {count} times, so the limit can't go lower");
  return null;
}

const isUsedUp = (code) => code.maxUses !== null && code.maxUses !== undefined && code.usedCount >= code.maxUses;

function CreateForm({ guildId, onCreated }) {
  const t = useT();
  const { toast } = useToast();
  const [code, setCode] = useState("");
  const [percentOff, setPercentOff] = useState("");
  const [maxUses, setMaxUses] = useState("");
  const [touched, setTouched] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const errors = {
    code: codeError(code, t),
    percentOff: percentError(percentOff, t),
    maxUses: maxUsesError(maxUses, t),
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
        setError(t.api(body.message, "Could not create the code."));
      } else {
        onCreated(body.code);
        setCode("");
        setPercentOff("");
        setMaxUses("");
        setTouched({});
        setSubmitted(false);
        toast(t("Code created"), t("{code} gives {percent}% off.", { code: body.code.code, percent: body.code.percentOff }), { type: "success" });
      }
    } catch {
      setError(t("Could not reach the server. Check your connection."));
    }
    setBusy(false);
  };

  return (
    <form onSubmit={submit} noValidate className="rounded-2xl border border-white/10 bg-[#0d0d0f] p-5 sm:p-6">
      <p className="font-mono text-[10px] tracking-[0.25em] text-white/45">{t("NEW CODE")}</p>
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_7rem_9rem_auto] sm:items-start">
        <Field label={t("Code")} error={show("code")}>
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
                {t("Generate")}
              </Button>
            </div>
          )}
        </Field>
        <Field label={t("discount::Percent off")} error={show("percentOff")}>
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
        <Field label={t("discount::Max uses")} optional error={show("maxUses")}>
          {({ id, invalid }) => (
            <input
              id={id}
              value={maxUses}
              onChange={(event) => setMaxUses(event.target.value.replace(/[^0-9]/g, "").slice(0, 7))}
              onBlur={blur("maxUses")}
              aria-invalid={invalid}
              inputMode="numeric"
              placeholder={t("Unlimited")}
              className={inputClass}
            />
          )}
        </Field>
        <div className="flex flex-col gap-1.5">
          <span className="hidden text-sm font-bold sm:block" aria-hidden="true">
            &nbsp;
          </span>
          <Button type="submit" variant="primary" busy={busy}>
            {t("Add")}
          </Button>
        </div>
      </div>
      {error && (
        <p className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-300" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

function EditModal({ code, onClose, onSaved }) {
  const t = useT();
  const [percentOff, setPercentOff] = useState(String(code.percentOff));
  const [maxUses, setMaxUses] = useState(code.maxUses === null || code.maxUses === undefined ? "" : String(code.maxUses));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const errors = { percentOff: percentError(percentOff, t), maxUses: maxUsesError(maxUses, t, code.usedCount) };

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
        setError(t.api(body.message, "Could not save the code."));
        setBusy(false);
        return;
      }
      setBusy(false);
      onSaved(body.code);
    } catch {
      setError(t("Could not reach the server. Check your connection."));
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      size="sm"
      title={t("Edit {code}", { code: code.code })}
      description={t.n(code.usedCount, "Used {count} time so far.", "Used {count} times so far.")}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t("Cancel")}
          </Button>
          <Button variant="primary" onClick={save} busy={busy} disabled={Boolean(errors.percentOff || errors.maxUses)}>
            {t("Save")}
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
        <Field label={t("Percent off")} error={errors.percentOff}>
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
        <Field label={t("Max uses")} optional error={errors.maxUses} hint={t("Leave empty for no limit.")}>
          {({ id, invalid }) => (
            <input
              id={id}
              value={maxUses}
              onChange={(event) => setMaxUses(event.target.value.replace(/[^0-9]/g, "").slice(0, 7))}
              aria-invalid={invalid}
              inputMode="numeric"
              placeholder={t("Unlimited")}
              className={inputClass}
            />
          )}
        </Field>
        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-300" role="alert">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}

function Usage({ code }) {
  const t = useT();
  const limited = code.maxUses !== null && code.maxUses !== undefined;
  if (!limited) {
    return (
      <p className="text-xs font-medium text-white/40">
        {t("{count} used · no limit", { count: code.usedCount })}
      </p>
    );
  }
  const ratio = Math.min(1, code.maxUses > 0 ? code.usedCount / code.maxUses : 1);
  return (
    <div className="flex items-center gap-2">
      <p className="shrink-0 text-xs font-medium text-white/40">
        {t("{used} / {max} used", { used: code.usedCount, max: code.maxUses })}
      </p>
      <div
        className="h-1 w-20 overflow-hidden rounded-full bg-white/10"
        role="progressbar"
        aria-label={t("Uses")}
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
  const t = useT();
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
        toast(t("Could not update code"), t.api(body.message, "Try again in a moment."), { type: "error" });
      } else {
        if (body.code) replace(body.code);
        toast(active ? t("Code turned on") : t("Code turned off"), active ? t("{code} works at checkout again.", { code: code.code }) : t("{code} no longer works at checkout.", { code: code.code }), {
          type: "success",
        });
        router.refresh();
      }
    } catch {
      replace({ id: code.id, active: !active });
      toast(t("Could not update code"), t("Check your connection and try again."), { type: "error" });
    }
    setToggling((prev) => {
      const next = new Set(prev);
      next.delete(code.id);
      return next;
    });
  };

  const remove = (code) =>
    confirm({
      title: t("Delete this code?"),
      description: <>{t("{code} stops working at checkout right away. This can't be undone.", { code: <b>{code.code}</b> })}</>,
      confirmText: t("Delete code"),
      cancelText: t("Keep it"),
      destructive: true,
      onConfirm: async () => {
        let body;
        try {
          const response = await fetch(`/api/codes/${code.id}`, { method: "DELETE" });
          body = await response.json().catch(() => ({ error: true }));
        } catch {
          throw new Error(t("Could not reach the server. Check your connection."));
        }
        if (body.error) throw new Error(t.api(body.message, "Could not delete the code."));
        setCodes((prev) => prev.filter((c) => c.id !== code.id));
        toast(t("Code deleted"), t("{code} no longer works.", { code: code.code }));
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
        {t("Buyers use {command} in Discord.", { command: <span className="font-mono text-white/70">/buy code:SUMMER20</span> })}
      </p>

      {codes.length === 0 ? (
        <EmptyState title={t("No discount codes yet")}>{t("Create a code above and share it with your members.")}</EmptyState>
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
                      <CopyButton value={code.code} label={t("Copy {code}", { code: code.code })} />
                    </span>
                    <Badge tone="accent">-{code.percentOff}%</Badge>
                    {!code.active && <Badge>{t("code::Off")}</Badge>}
                    {code.active && usedUp && <Badge tone="warning">{t("code::Used up")}</Badge>}
                  </div>
                  <Usage code={code} />
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Switch
                    size="sm"
                    on={code.active}
                    disabled={toggling.has(code.id)}
                    onChange={(next) => toggle(code, next)}
                    label={code.active ? t("Turn off {code}", { code: code.code }) : t("Turn on {code}", { code: code.code })}
                  />
                  <Button size="sm" onClick={() => setEditing(code)}>
                    {t("Edit")}
                  </Button>
                  <Button size="sm" variant="dangerGhost" onClick={() => remove(code)}>
                    {t("Delete")}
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
            toast(t("Code updated"), t("{code} now gives {percent}% off.", { code: saved.code, percent: saved.percentOff }), { type: "success" });
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
