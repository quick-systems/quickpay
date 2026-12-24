"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { useToast } from "@/components/ToastContext";
import { usePopup } from "@/components/PopupContext";
import { Badge, Button, Field, Switch } from "@/components/ui/controls";
import { inputClass } from "@/components/ui/styles";
import { Panel, linkButtonClass } from "@/components/dash/ui";
import { useSetup } from "@/components/dash/setup/useSetup";
import { useT } from "@/components/i18n/I18nProvider";

async function call(url, method, body) {
  const res = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  return res.json().catch(() => ({ error: true }));
}

const kb = (bytes) => (bytes == null ? "" : bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${Math.round(bytes / 102.4) / 10} KB` : `${Math.round(bytes / 104857.6) / 10} MB`);

function NewSchedule({ allowAffiliates, timezones, onClose }) {
  const t = useT();
  const router = useRouter();
  const { toast } = useToast();
  const guessed = typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC";
  const [form, setForm] = useState({ kind: "sales", frequency: "weekly", scope: "period", timezone: timezones.includes(guessed) ? guessed : "UTC", notify: true });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (patch) => setForm((current) => ({ ...current, ...patch }));

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const data = await call("/api/exports/schedules", "POST", form);
      if (data.error) setError(t.api(data.message, "Try again in a moment."));
      else {
        toast(t("Schedule created"), t("The first file is made after the current period ends."), { type: "success" });
        router.refresh();
        onClose();
        return;
      }
    } catch {
      setError(t("Check your connection and try again."));
    }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Field label={t("What")}>
        {({ id }) => (
          <select id={id} className={inputClass} value={form.kind} onChange={(event) => set({ kind: event.target.value })} disabled={busy}>
            <option value="sales">{t("Sales")}</option>
            {allowAffiliates && <option value="affiliate_referrals">{t("Affiliate commissions")}</option>}
          </select>
        )}
      </Field>
      <Field label={t("How often")}>
        {({ id }) => (
          <select id={id} className={inputClass} value={form.frequency} onChange={(event) => set({ frequency: event.target.value })} disabled={busy}>
            <option value="daily">{t("Daily")}</option>
            <option value="weekly">{t("Weekly")}</option>
            <option value="monthly">{t("Monthly")}</option>
          </select>
        )}
      </Field>
      <Field label={t("Each file has")}>
        {({ id }) => (
          <select id={id} className={inputClass} value={form.scope} onChange={(event) => set({ scope: event.target.value })} disabled={busy}>
            <option value="period">{t("That period's rows")}</option>
            <option value="all">{t("Everything up to then")}</option>
          </select>
        )}
      </Field>
      <Field label={t("Time zone")}>
        {({ id }) => (
          <select id={id} className={inputClass} value={form.timezone} onChange={(event) => set({ timezone: event.target.value })} disabled={busy}>
            {timezones.map((zone) => (
              <option key={zone} value={zone}>
                {zone.replace(/_/g, " ")}
              </option>
            ))}
          </select>
        )}
      </Field>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-4">
        <Switch on={form.notify} onChange={(notify) => set({ notify })} label={t("Discord message when a file is ready")} disabled={busy} />
        <span aria-hidden="true" className="text-sm text-qp-text-2">{t("Discord message when a file is ready")}</span>
      </div>
      {error && (
        <p role="alert" className="text-sm font-medium text-red-400 sm:col-span-2 lg:col-span-4">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-4">
        <Button type="submit" variant="primary" busy={busy}>
          {t("Create schedule")}
        </Button>
        <Button onClick={onClose} disabled={busy}>
          {t("Cancel")}
        </Button>
      </div>
    </form>
  );
}

export default function ExportSchedules({ canManage, allowAffiliates, limit, retentionDays, timezones, schedules, files }) {
  const t = useT();
  const router = useRouter();
  const { toast } = useToast();
  const { confirm } = usePopup();
  const creating = useSetup("schedule");
  const full = schedules.length >= limit;

  async function patch(schedule, body) {
    const data = await call(`/api/exports/schedules/${encodeURIComponent(schedule.id)}`, "PATCH", body);
    if (data.error) toast(t("Could not change the schedule"), t.api(data.message, "Try again in a moment."), { type: "error" });
    router.refresh();
  }

  const remove = (schedule) =>
    confirm({
      title: t("Delete this schedule?"),
      description: t("Its files are deleted too. Download any you still need first."),
      confirmText: t("Delete schedule"),
      cancelText: t("Keep it"),
      destructive: true,
      onConfirm: async () => {
        const data = await call(`/api/exports/schedules/${encodeURIComponent(schedule.id)}`, "DELETE");
        if (data.error) throw new Error(t.api(data.message, "Try again in a moment."));
        router.refresh();
      },
    });

  const STATUS = { ready: [t("Ready"), "success"], pending: [t("Being made"), "neutral"], failed: [t("Failed"), "danger"] };

  return (
    <>
      {canManage && limit > 0 && !full && creating.open && (
        <Panel id="new-schedule" title={t("New schedule")}>
          <NewSchedule allowAffiliates={allowAffiliates} timezones={timezones} onClose={creating.close} />
        </Panel>
      )}

      <Panel
        id="export-schedules"
        title={limit === 0 ? t("Scheduled exports come with Pro and Network") : t("{used} of {limit} schedules", { used: schedules.length, limit })}
        description={
          limit === 0
            ? t("Pro keeps up to 3 schedules with files for 30 days, Network 10 with files for 90 days. Export CSV on the Sales page stays free on every plan.")
            : t("A file is made about an hour after each period ends, in the time zone you choose. Files stay for {days} days.", { days: retentionDays })
        }
      >
        {limit > 0 && schedules.length === 0 && <p className="mt-4 text-sm text-qp-text-2">{t("No schedules yet.")}</p>}
        {schedules.length > 0 && (
          <ul className="mt-3 divide-y divide-white/[0.06]">
            {schedules.map((schedule) => (
              <li key={schedule.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 text-sm last:pb-0">
                <span className="font-semibold text-qp-text">
                  {schedule.kindLabel}, {schedule.frequencyLabel.toLowerCase()}
                </span>
                <span className="text-qp-hint text-qp-text-2">{schedule.scope === "all" ? t("everything up to then") : t("that period's rows")}</span>
                <span className="text-qp-hint text-qp-text-3">{schedule.timezone.replace(/_/g, " ")}</span>
                {!schedule.covered ? (
                  <Badge tone="warning" dot>
                    {t("Paused: over your plan's limit")}
                  </Badge>
                ) : !schedule.active ? (
                  <Badge>{t("Paused")}</Badge>
                ) : (
                  <span className="text-qp-hint text-qp-text-2">{t("Next file {date}", { date: schedule.nextRun })}</span>
                )}
                {canManage && (
                  <span className="ml-auto flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => patch(schedule, { active: !schedule.active })}>
                      {schedule.active ? t("Pause") : t("Resume")}
                    </Button>
                    <Button size="sm" variant="dangerGhost" onClick={() => remove(schedule)}>
                      {t("Delete")}
                    </Button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
        {canManage && limit > 0 && full && <p className="mt-4 text-sm text-qp-text-2">{t("Your plan has no room for another schedule. Delete one first.")}</p>}
      </Panel>

      <Panel id="export-files" title={t("Ready to download")}>
        {files.length === 0 ? (
          <p className="mt-4 text-sm text-qp-text-2">{t("Files appear here after the first period of a schedule ends.")}</p>
        ) : (
          <ul className="mt-3 divide-y divide-white/[0.06]">
            {files.map((file) => {
              const [label, tone] = STATUS[file.status] ?? STATUS.pending;
              return (
                <li key={file.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 text-sm last:pb-0">
                  <Badge tone={tone} dot>
                    {label}
                  </Badge>
                  <span className="font-medium text-qp-text">{file.kindLabel}</span>
                  <span className="text-qp-text-2">{file.period}</span>
                  {file.status === "ready" && (
                    <span className="text-qp-hint text-qp-text-3">
                      {[t.n(file.rows ?? 0, "{count} row", "{count} rows"), kb(file.bytes), file.expires && t("kept until {date}", { date: file.expires })].filter(Boolean).join(", ")}
                    </span>
                  )}
                  {file.status === "failed" && (
                    <span className="text-qp-hint text-red-300/90">
                      {file.error === "too_large" ? t("Too many rows for one file. Use a shorter period.") : t("Could not be made after several tries.")}
                    </span>
                  )}
                  {file.status === "pending" && file.attempts > 0 && <span className="text-qp-hint text-amber-200/80">{t("Retrying")}</span>}
                  {file.status === "ready" && (
                    <a href={`/api/exports/files/${encodeURIComponent(file.id)}`} download className={`${linkButtonClass} ml-auto`}>
                      {t("Download CSV")}
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </>
  );
}
