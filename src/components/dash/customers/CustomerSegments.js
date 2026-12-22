"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";

import { Badge, Button } from "@/components/ui/controls";
import { inputClass } from "@/components/ui/styles";
import { useToast } from "@/components/ToastContext";
import { useT } from "@/components/i18n/I18nProvider";

/**
 * Saved filters. Using one is a link to the list with its filters; saving a new one needs Pro, and segments saved
 * before a downgrade stay usable.
 */
export default function CustomerSegments({ segments, filters, canSave, canManage, planAllows }) {
  const t = useT();
  const router = useRouter();
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(event) {
    event.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    try {
      const response = await fetch("/api/customers/segments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, filters }) });
      const data = await response.json().catch(() => ({ error: true }));
      if (data.error) toast(t("Could not save the segment"), data.code === "plan_feature" ? t("Segments come with Pro and Network.") : t.api(data.message, "Try again in a moment."), { type: "error" });
      else {
        setName("");
        toast(t("Segment saved"), data.segment.name, { type: "success" });
        router.refresh();
      }
    } catch {
      toast(t("Could not save the segment"), t("Check your connection and try again."), { type: "error" });
    }
    setBusy(false);
  }

  async function remove(segment) {
    try {
      const response = await fetch(`/api/customers/segments/${encodeURIComponent(segment.id)}`, { method: "DELETE" });
      const data = await response.json().catch(() => ({ error: true }));
      if (data.error) toast(t("Could not delete the segment"), t.api(data.message, "Try again in a moment."), { type: "error" });
      else router.refresh();
    } catch {
      toast(t("Could not delete the segment"), t("Check your connection and try again."), { type: "error" });
    }
  }

  if (segments.length === 0 && !canManage) return null;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="qp-label text-white/45">{t("SEGMENTS")}</span>
        <Badge tone="accent">Pro</Badge>
        {segments.map((segment) => (
          <span key={segment.id} className="inline-flex items-center gap-1 rounded-full border border-qp-line bg-white/5 pl-3 text-xs font-semibold text-white/80">
            <Link href={segment.href} className="rounded outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-qp-accent/50">
              {segment.name}
            </Link>
            {canManage ? (
              <button
                type="button"
                onClick={() => remove(segment)}
                aria-label={t("Delete segment {name}", { name: segment.name })}
                className="rounded-full px-2 py-1 text-white/40 outline-none hover:text-red-300 focus-visible:ring-2 focus-visible:ring-qp-accent/50"
              >
                <span aria-hidden="true">×</span>
              </button>
            ) : (
              <span className="pr-3" />
            )}
          </span>
        ))}
      </div>
      {canManage && planAllows && canSave && (
        <form onSubmit={save} className="flex flex-wrap items-center gap-2">
          <label htmlFor="segment-name" className="sr-only">
            {t("Segment name")}
          </label>
          <input id="segment-name" className={`${inputClass} w-56 max-w-full`} value={name} maxLength={60} onChange={(event) => setName(event.target.value)} placeholder={t("Name these filters")} />
          <Button type="submit" size="sm" busy={busy} disabled={!name.trim()}>
            {t("Save as segment")}
          </Button>
        </form>
      )}
      {canManage && !planAllows && (
        <p className="text-xs text-white/50">
          {t("Saving filters as segments comes with Pro and Network.")}{" "}
          <Link href="/dash/account#plan" className="font-semibold text-qp-accent-text underline-offset-4 hover:underline">
            {t("See plans")}
          </Link>
        </p>
      )}
    </div>
  );
}
