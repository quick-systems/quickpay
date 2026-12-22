"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";

import { useToast } from "@/components/ToastContext";
import { usePopup } from "@/components/PopupContext";
import { Badge, Button, CopyButton, Field, Notice, Switch, inputClass } from "@/components/ui/controls";
import { Panel, textLinkClass } from "@/components/dash/ui";
import { webhookUrlError } from "@/lib/website-settings";
import { SUBSCRIBABLE_EVENTS } from "@/lib/webhook-events";
import { useT } from "@/components/i18n/I18nProvider";

const STATE_TONES = { active: "success", disabled: "neutral", paused: "warning" };

function useEndpointsApi(websiteId) {
  const base = `/api/websites/${encodeURIComponent(websiteId)}/endpoints`;
  return async (path, init) => {
    const res = await fetch(`${base}${path}`, { headers: { "Content-Type": "application/json" }, ...init });
    return res.json().catch(() => ({ error: true }));
  };
}

function testText(t, test) {
  if (!test) return null;
  if (test.delivered) return t("Your endpoint answered {status}.", { status: test.status });
  if (test.status) return t("Your endpoint answered {status}", { status: test.status });
  if (test.reason === "blocked_host") return t("The address points to a private network");
  if (test.reason === "timeout") return t("No answer within 5 seconds");
  if (test.reason === "invalid_url") return t("The webhook address is not valid");
  return t("Could not connect");
}

function Health({ t, health }) {
  if (!health || !health.attempts) return <span className="text-white/40">{t("No attempts in the last 7 days")}</span>;
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-1">
      <span>{t("{rate}% delivered", { rate: t.number(health.successRate ?? 0, { maximumFractionDigits: 1 }) })}</span>
      <span className="text-white/40">{t.n(health.attempts, "{count} attempt", "{count} attempts")}</span>
      {health.averageMs != null && <span className="text-white/40">{t("about {ms} ms", { ms: health.averageMs })}</span>}
    </span>
  );
}

function EventPicker({ t, value, onChange, idPrefix }) {
  const all = value.length === 0;
  const toggle = (event) => {
    const base = all ? [...SUBSCRIBABLE_EVENTS] : value;
    const next = base.includes(event) ? base.filter((item) => item !== event) : [...base, event];
    onChange(next.length === SUBSCRIBABLE_EVENTS.length ? [] : next);
  };
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-bold text-white">{t("Events")}</legend>
      <label className="flex items-center gap-2 text-sm text-white/70">
        <input type="checkbox" checked={all} onChange={() => onChange(all ? [SUBSCRIBABLE_EVENTS[0]] : [])} className="h-4 w-4 accent-qp-accent" />
        {t("Every event, also ones added later")}
      </label>
      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {SUBSCRIBABLE_EVENTS.map((event) => (
          <label key={event} htmlFor={`${idPrefix}-${event}`} className="flex items-center gap-2 font-mono text-xs text-white/70">
            <input id={`${idPrefix}-${event}`} type="checkbox" checked={all || value.includes(event)} onChange={() => toggle(event)} className="h-4 w-4 accent-qp-accent" />
            {event}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function SecretOnce({ t, secret, onDone }) {
  return (
    <Notice
      tone="accent"
      title={t("Copy the signing secret now")}
      action={
        <Button size="sm" onClick={onDone}>
          {t("Done")}
        </Button>
      }
    >
      <span className="flex items-center gap-2">
        <span className="break-all font-mono text-xs text-white/80">{secret}</span>
        <CopyButton value={secret} label={t("Copy signing secret")} />
      </span>
      <span className="mt-1 block">{t("It is shown only this once. Rotate it if it is lost.")}</span>
    </Notice>
  );
}

function EndpointRow({ t, endpoint, health, canManage, call, allowed, onChanged, onSecret }) {
  const { toast } = useToast();
  const { confirm } = usePopup();
  const [busy, setBusy] = useState(null);
  const [editing, setEditing] = useState(false);
  const [events, setEvents] = useState(endpoint.events);
  const [description, setDescription] = useState(endpoint.description ?? "");
  const [url, setUrl] = useState(endpoint.url);
  const [lastTest, setLastTest] = useState(null);

  const run = async (name, work) => {
    setBusy(name);
    try {
      await work();
    } catch {
      toast(t("Something went wrong"), t("Check your connection and try again."), { type: "error" });
    }
    setBusy(null);
  };

  const patch = (body, done) =>
    run("save", async () => {
      const data = await call(`/${encodeURIComponent(endpoint.id)}`, { method: "PATCH", body: JSON.stringify(body) });
      if (data.error) toast(t("Could not save the endpoint"), t.api(data.message, "Try again in a moment."), { type: "error" });
      else {
        done?.();
        onChanged();
      }
    });

  const test = () =>
    run("test", async () => {
      const data = await call(`/${encodeURIComponent(endpoint.id)}/test`, { method: "POST" });
      if (data.error) return toast(t("Test failed"), t.api(data.message, "Try again in a moment."), { type: "error" });
      setLastTest(data.test);
      if (data.test.delivered) toast(t("Test delivered"), testText(t, data.test), { type: "success" });
      else toast(t("Test failed"), testText(t, data.test), { type: "error" });
      onChanged();
    });

  const rotate = () =>
    confirm({
      title: t("Rotate the signing secret?"),
      description: t("The current secret stops working right away. Events signed with the new secret fail verification on your server until you update it there."),
      confirmText: t("Rotate secret"),
      cancelText: t("Keep current"),
      destructive: true,
      onConfirm: async () => {
        const data = await call(`/${encodeURIComponent(endpoint.id)}/rotate`, { method: "POST" });
        if (data.error || !data.secret) throw new Error(t.api(data.message, "Could not rotate the secret. Try again in a moment."));
        onSecret(data.secret);
      },
    });

  const remove = () =>
    confirm({
      title: t("Remove this endpoint?"),
      description: t("Nothing more is sent to it, and its delivery history goes with it."),
      confirmText: t("Remove endpoint"),
      cancelText: t("Keep it"),
      destructive: true,
      onConfirm: async () => {
        const data = await call(`/${encodeURIComponent(endpoint.id)}`, { method: "DELETE" });
        if (data.error) throw new Error(t.api(data.message, "Try again in a moment."));
        onChanged();
      },
    });

  const urlProblem = t.api(webhookUrlError(url)) || null;
  const stateLabel = { active: t("Active"), disabled: t("Switched off"), paused: t("Paused by plan") }[endpoint.state];

  return (
    <li className="flex flex-col gap-3 px-4 py-4 sm:px-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Badge tone={STATE_TONES[endpoint.state]} dot>
          {stateLabel}
        </Badge>
        <span className="min-w-0 break-all font-mono text-xs text-white">{endpoint.url}</span>
        {canManage && (
          <span className="ml-auto">
            <Switch
              size="sm"
              on={endpoint.enabled}
              disabled={busy !== null || (!endpoint.enabled && !allowed)}
              label={endpoint.enabled ? t("Switch this endpoint off") : t("Switch this endpoint on")}
              onChange={(next) => patch({ enabled: next })}
            />
          </span>
        )}
      </div>
      {endpoint.description && <p className="text-xs text-white/55">{endpoint.description}</p>}
      <div className="grid grid-cols-1 gap-2 text-xs text-white/60 sm:grid-cols-3">
        <div>
          <p className="text-white/40">{t("Events")}</p>
          <p className="font-mono">{endpoint.events.length ? endpoint.events.join(", ") : t("All events")}</p>
        </div>
        <div>
          <p className="text-white/40">{t("Last 7 days")}</p>
          <Health t={t} health={health} />
        </div>
        <div>
          <p className="text-white/40">{t("Last problem")}</p>
          <p>{health?.lastError ? health.lastError : "-"}</p>
        </div>
      </div>
      {lastTest && (
        <p className={`text-xs ${lastTest.delivered ? "text-emerald-300" : "text-amber-200/90"}`} role="status">
          {lastTest.delivered ? t("Test delivered") : t("Test failed")}: {testText(t, lastTest)}
        </p>
      )}
      {canManage && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" busy={busy === "test"} disabled={busy !== null} onClick={test}>
            {t("Send test event")}
          </Button>
          <Button size="sm" disabled={busy !== null} onClick={() => setEditing((value) => !value)} aria-expanded={editing}>
            {editing ? t("Close") : t("Edit")}
          </Button>
          <Button size="sm" disabled={busy !== null} onClick={rotate}>
            {t("Rotate secret")}
          </Button>
          <Button size="sm" variant="danger" disabled={busy !== null} onClick={remove}>
            {t("Remove")}
          </Button>
        </div>
      )}
      {editing && (
        <form
          noValidate
          className="flex flex-col gap-4 rounded-qp-control border border-qp-line p-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (urlProblem) return;
            patch({ url: url.trim(), description, events }, () => setEditing(false));
          }}
        >
          <Field label={t("Endpoint URL")} error={urlProblem}>
            {({ id, invalid, describedBy }) => (
              <input id={id} value={url} onChange={(event) => setUrl(event.target.value)} inputMode="url" autoComplete="off" spellCheck={false} aria-invalid={invalid || undefined} aria-describedby={describedBy} className={inputClass} />
            )}
          </Field>
          <Field label={t("Description")} optional>
            {({ id }) => <input id={id} value={description} maxLength={120} onChange={(event) => setDescription(event.target.value)} className={inputClass} />}
          </Field>
          <EventPicker t={t} value={events} onChange={setEvents} idPrefix={`edit-${endpoint.id}`} />
          <div>
            <Button type="submit" variant="primary" busy={busy === "save"} disabled={Boolean(urlProblem)}>
              {t("Save")}
            </Button>
          </div>
        </form>
      )}
    </li>
  );
}

export default function WebhookEndpoints({ websiteId, endpoints, health, allowed, limit, networkExtra, upgradeName, canManage, primary }) {
  const t = useT();
  const router = useRouter();
  const { toast } = useToast();
  const call = useEndpointsApi(websiteId);
  const [adding, setAdding] = useState(false);
  const [url, setUrl] = useState("");
  const [description, setDescription] = useState("");
  const [events, setEvents] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [secret, setSecret] = useState(null);
  const [firstTest, setFirstTest] = useState(null);

  const paused = endpoints.filter((endpoint) => endpoint.state === "paused").length;
  const full = endpoints.length >= limit;
  const refresh = () => router.refresh();

  const create = async (event) => {
    event.preventDefault();
    const problem = t.api(webhookUrlError(url) || (url.trim() ? null : "Enter a valid https webhook URL")) || null;
    if (problem) return setError(problem);
    setSaving(true);
    setError(null);
    try {
      const data = await call("", { method: "POST", body: JSON.stringify({ url: url.trim(), description, events }) });
      if (data.error) setError(t.api(data.message, "Could not save the endpoint. Try again."));
      else {
        setSecret(data.secret);
        setFirstTest(data.test);
        setAdding(false);
        setUrl("");
        setDescription("");
        setEvents([]);
        refresh();
      }
    } catch {
      setError(t("Could not reach quickpay. Check your connection and try again."));
    }
    setSaving(false);
  };

  return (
    <Panel
      id="webhook-endpoints"
      label={t("ENDPOINTS")}
      title={t("Where events are sent")}
      description={t("Every event goes to the primary endpoint. On Network, up to {count} more endpoints can each receive all events or only the ones they choose.", { count: networkExtra })}
      actions={
        canManage && allowed && !full && !adding ? (
          <Button size="sm" variant="primary" onClick={() => setAdding(true)}>
            {t("Add endpoint")}
          </Button>
        ) : null
      }
    >
      <div className="mt-5 flex flex-col gap-4">
        {!allowed && (
          <Notice tone={paused ? "warning" : "neutral"} title={paused ? t("Extra endpoints are paused") : t("More endpoints on {plan}", { plan: upgradeName ?? "Network" })}>
            {paused
              ? t("Your plan includes only the primary endpoint, so nothing is sent to the others. They are kept as they are and resume after an upgrade to {plan}.", { plan: upgradeName ?? "Network" })
              : t("Send events to several endpoints, each with its own secret and event list.")}{" "}
            <Link href="/dash/account#plan" className={textLinkClass}>
              {t("See plans")}
            </Link>
          </Notice>
        )}

        {secret && <SecretOnce t={t} secret={secret} onDone={() => setSecret(null)} />}
        {firstTest && (
          <p className={`text-xs ${firstTest.delivered ? "text-emerald-300" : "text-amber-200/90"}`} role="status">
            {firstTest.delivered ? t("Test delivered") : t("Test failed")}: {testText(t, firstTest)}
          </p>
        )}

        <ul className="divide-y divide-white/[0.06] overflow-hidden rounded-qp-control border border-qp-line">
          <li className="flex flex-col gap-3 px-4 py-4 sm:px-5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <Badge tone={primary.url ? "success" : "neutral"} dot>
                {primary.url ? t("Primary") : t("Off")}
              </Badge>
              <span className="min-w-0 break-all font-mono text-xs text-white">{primary.url || t("No webhook address is set")}</span>
              <Link href={`/dash/websites/${websiteId}?tab=webhook`} className={`${textLinkClass} ml-auto text-xs`}>
                {t("Webhook settings")}
              </Link>
            </div>
            <div className="grid grid-cols-1 gap-2 text-xs text-white/60 sm:grid-cols-3">
              <div>
                <p className="text-white/40">{t("Events")}</p>
                <p>{t("All events")}</p>
              </div>
              <div>
                <p className="text-white/40">{t("Last 7 days")}</p>
                <Health t={t} health={health.primary} />
              </div>
              <div>
                <p className="text-white/40">{t("Last problem")}</p>
                <p>{health.primary?.lastError ?? "-"}</p>
              </div>
            </div>
          </li>
          {endpoints.map((endpoint) => (
            <EndpointRow
              key={endpoint.id}
              t={t}
              endpoint={endpoint}
              health={health[endpoint.id]}
              canManage={canManage}
              call={call}
              allowed={allowed}
              onChanged={refresh}
              onSecret={(value) => {
                setSecret(value);
                toast(t("Secret rotated"), t("Update it wherever you verify signatures."), { type: "success" });
              }}
            />
          ))}
        </ul>

        {adding && (
          <form onSubmit={create} noValidate className="flex flex-col gap-4 rounded-qp-control border border-qp-line p-4">
            <Field label={t("Endpoint URL")} error={error} hint={t("Must be https. A signed test event is sent as soon as it is added.")}>
              {({ id, invalid, describedBy }) => (
                <input
                  id={id}
                  value={url}
                  onChange={(event) => {
                    setUrl(event.target.value);
                    setError(null);
                  }}
                  placeholder="https://api.example.com/quickpay/webhook"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  aria-invalid={invalid || undefined}
                  aria-describedby={describedBy}
                  className={inputClass}
                />
              )}
            </Field>
            <Field label={t("Description")} optional>
              {({ id }) => <input id={id} value={description} maxLength={120} onChange={(event) => setDescription(event.target.value)} className={inputClass} />}
            </Field>
            <EventPicker t={t} value={events} onChange={setEvents} idPrefix="new-endpoint" />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="primary" busy={saving}>
                {t("Add endpoint")}
              </Button>
              <Button onClick={() => setAdding(false)} disabled={saving}>
                {t("Cancel")}
              </Button>
            </div>
          </form>
        )}
        {allowed && full && <p className="text-xs text-white/45">{t("This website has every endpoint its plan includes.")}</p>}
      </div>
    </Panel>
  );
}
