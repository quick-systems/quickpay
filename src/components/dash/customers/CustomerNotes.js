"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";

import { Badge, Button, Field } from "@/components/ui/controls";
import { inputClass } from "@/components/ui/styles";
import { Empty, Panel } from "@/components/dash/ui";
import { useToast } from "@/components/ToastContext";
import { useT } from "@/components/i18n/I18nProvider";

const NOTE_MAX = 2000;

/** The team's internal notes about one customer. Writing needs Pro; notes written before a downgrade stay. */
export default function CustomerNotes({ customerId, notes, canManage, planAllows }) {
  const t = useT();
  const router = useRouter();
  const { toast } = useToast();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const base = `/api/customers/${encodeURIComponent(customerId)}/notes`;

  async function add(event) {
    event.preventDefault();
    if (busy || !text.trim()) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(base, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ body: text }) });
      const data = await response.json().catch(() => ({ error: true }));
      if (data.error) setError(data.code === "plan_feature" ? t("Customer notes come with Pro and Network.") : t.api(data.message, "Try again in a moment."));
      else {
        setText("");
        router.refresh();
      }
    } catch {
      setError(t("Check your connection and try again."));
    }
    setBusy(false);
  }

  async function remove(note) {
    try {
      const response = await fetch(`${base}/${encodeURIComponent(note.id)}`, { method: "DELETE" });
      const data = await response.json().catch(() => ({ error: true }));
      if (data.error) toast(t("Could not delete the note"), t.api(data.message, "Try again in a moment."), { type: "error" });
      else router.refresh();
    } catch {
      toast(t("Could not delete the note"), t("Check your connection and try again."), { type: "error" });
    }
  }

  return (
    <Panel
      id="customer-notes"
      label={t("NOTES")}
      title={t("Internal notes")}
      description={t("Only your team sees these. They are never sent to the customer.")}
      actions={<Badge tone="accent">Pro</Badge>}
    >
      {notes.length === 0 ? (
        <div className="mt-4">
          <Empty title={t("No notes yet")}>{t("Keep context for your team, like a support conversation or an agreed exception.")}</Empty>
        </div>
      ) : (
        <ul className="mt-4 flex flex-col gap-2">
          {notes.map((note) => (
            <li key={note.id} className="rounded-qp-control border border-qp-line p-3">
              <p className="whitespace-pre-wrap break-words text-sm text-white/85">{note.body}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-white/45">
                <span>{t.date(note.at, { dateStyle: "medium", timeStyle: "short" })}</span>
                {note.author && <span>{note.author}</span>}
                {canManage && (
                  <Button size="sm" className="ml-auto" onClick={() => remove(note)}>
                    {t("Delete")}
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {canManage && planAllows && (
        <form onSubmit={add} className="mt-4 flex flex-col gap-3">
          <Field label={t("New note")} counter={`${text.length}/${NOTE_MAX}`} error={error}>
            {({ id, describedBy }) => (
              <textarea
                id={id}
                aria-describedby={describedBy}
                className={`${inputClass} min-h-24`}
                value={text}
                maxLength={NOTE_MAX}
                onChange={(event) => setText(event.target.value)}
                disabled={busy}
              />
            )}
          </Field>
          <div>
            <Button type="submit" variant="primary" busy={busy} disabled={!text.trim()}>
              {t("Add note")}
            </Button>
          </div>
        </form>
      )}
      {canManage && !planAllows && (
        <p className="mt-4 text-xs text-white/55">
          {t("Adding notes comes with Pro and Network. Notes you already have stay readable.")}{" "}
          <Link href="/dash/account#plan" className="font-semibold text-qp-accent-text underline-offset-4 hover:underline">
            {t("See plans")}
          </Link>
        </p>
      )}
    </Panel>
  );
}
