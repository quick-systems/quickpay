"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";

import { useToast } from "@/components/ToastContext";
import { usePopup } from "@/components/PopupContext";
import { Badge, Button, CopyButton, Field, Notice, inputClass } from "@/components/ui/controls";
import { Panel, textLinkClass } from "@/components/dash/ui";
import { useT } from "@/components/i18n/I18nProvider";

const STATE_TONES = { active: "success", expired: "neutral", revoked: "neutral" };

async function call(path, init) {
  const res = await fetch(`/api/developers/keys${path}`, { headers: { "Content-Type": "application/json" }, ...init });
  return res.json().catch(() => ({ error: true }));
}

function NewKey({ t, secret, onDone }) {
  return (
    <Notice
      tone="accent"
      title={t("Copy your API key now")}
      action={
        <Button size="sm" onClick={onDone}>
          {t("Done")}
        </Button>
      }
    >
      <span className="flex items-center gap-2">
        <span className="break-all font-mono text-xs text-white/80">{secret}</span>
        <CopyButton value={secret} label={t("Copy API key")} />
      </span>
      <span className="mt-1 block">{t("quickpay keeps only a hash of it, so it is shown only this once.")}</span>
    </Notice>
  );
}

function UsageBars({ t, days }) {
  const peak = Math.max(1, ...days.map((day) => day.requests));
  return (
    <div>
      <div className="flex h-20 items-end gap-1" role="img" aria-label={t("Requests per day")}>
        {days.map((day) => (
          <div key={day.date} className="flex-1 rounded-t-sm bg-qp-accent/60" style={{ height: `${Math.max(2, (day.requests / peak) * 100)}%` }} title={`${day.date}: ${day.requests}`} />
        ))}
      </div>
      <table className="sr-only">
        <caption>{t("Requests per day")}</caption>
        <tbody>
          {days.map((day) => (
            <tr key={day.date}>
              <th scope="row">{day.date}</th>
              <td>{day.requests}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const when = (t, value) => (value ? `${t.date(value, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC` : null);

export default function DeveloperKeys({ initialKeys, usage, scopes, allowed, upgradeName, limit, rateLimit, overlapHours, usageDays }) {
  const t = useT();
  const router = useRouter();
  const { toast } = useToast();
  const { confirm } = usePopup();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [chosen, setChosen] = useState(["sales:read"]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [secret, setSecret] = useState(null);

  const keys = initialKeys;
  const active = keys.filter((key) => key.state === "active").length;
  const full = active >= limit;
  const total = usage.days.reduce((sum, day) => sum + day.requests, 0);

  const create = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const data = await call("", { method: "POST", body: JSON.stringify({ name, scopes: chosen }) });
      if (data.error) setError(t.api(data.message, "Could not create the key. Try again."));
      else {
        setSecret(data.secret);
        setCreating(false);
        setName("");
        router.refresh();
      }
    } catch {
      setError(t("Could not reach quickpay. Check your connection and try again."));
    }
    setSaving(false);
  };

  const rotate = (key, overlap) =>
    confirm({
      title: overlap ? t("Rotate this key with a {hours} hour overlap?", { hours: overlapHours }) : t("Rotate this key now?"),
      description: overlap
        ? t("You get a new key with the same scopes. The old key keeps working for {hours} hours, then stops.", { hours: overlapHours })
        : t("You get a new key with the same scopes. The old key stops working right away."),
      confirmText: t("Rotate key"),
      cancelText: t("Cancel"),
      destructive: !overlap,
      onConfirm: async () => {
        const data = await call(`/${encodeURIComponent(key.id)}/rotate`, { method: "POST", body: JSON.stringify({ overlap }) });
        if (data.error || !data.secret) throw new Error(t.api(data.message, "Could not rotate the key. Try again in a moment."));
        setSecret(data.secret);
        router.refresh();
      },
    });

  const revoke = (key) =>
    confirm({
      title: t("Revoke this key?"),
      description: t("Requests with it are refused right away. This cannot be undone."),
      confirmText: t("Revoke key"),
      cancelText: t("Keep it"),
      destructive: true,
      onConfirm: async () => {
        const data = await call(`/${encodeURIComponent(key.id)}`, { method: "DELETE" });
        if (data.error) throw new Error(t.api(data.message, "Try again in a moment."));
        toast(t("Key revoked"), t("Requests with it are refused from now on."), { type: "success" });
        router.refresh();
      },
    });

  const stateLabel = (key) => ({ active: t("Active"), expired: t("Expired"), revoked: t("Revoked") })[key.state];

  return (
    <div className="flex flex-col gap-6">
      {!allowed && (
        <Notice tone={keys.some((key) => key.state === "active") ? "warning" : "neutral"} title={t("API access is part of {plan}", { plan: upgradeName ?? "Network" })}>
          {keys.some((key) => key.state === "active")
            ? t("Your keys are kept, but requests with them are refused until your plan includes API access again.")
            : t("Upgrade to make API keys and read your sales, products and subscriptions from your own systems.")}{" "}
          <Link href="/dash/account#plan" className={textLinkClass}>
            {t("See plans")}
          </Link>
        </Notice>
      )}

      {secret && <NewKey t={t} secret={secret} onDone={() => setSecret(null)} />}

      <Panel
        id="api-keys"
        label={t("API KEYS")}
        title={t("Keys")}
        description={t("{used} of {limit} keys in use. Send a key as Authorization: Bearer <key>. Each key may make {rate} requests a minute.", { used: active, limit, rate: rateLimit })}
        actions={
          allowed && !full && !creating ? (
            <Button size="sm" variant="primary" onClick={() => setCreating(true)}>
              {t("Create key")}
            </Button>
          ) : null
        }
      >
        {creating && (
          <form onSubmit={create} noValidate className="mt-5 flex flex-col gap-4 rounded-qp-control border border-qp-line p-4">
            <Field label={t("Name")} error={error} hint={t("Where the key is used, for example Accounting sync.")}>
              {({ id, invalid, describedBy }) => (
                <input id={id} value={name} maxLength={60} onChange={(event) => setName(event.target.value)} aria-invalid={invalid || undefined} aria-describedby={describedBy} className={inputClass} />
              )}
            </Field>
            <fieldset className="flex flex-col gap-2">
              <legend className="text-sm font-bold text-white">{t("Scopes")}</legend>
              {scopes.map((scope) => (
                <label key={scope} className="flex items-center gap-2 font-mono text-xs text-white/75">
                  <input
                    type="checkbox"
                    checked={chosen.includes(scope)}
                    onChange={() => setChosen((list) => (list.includes(scope) ? list.filter((item) => item !== scope) : [...list, scope]))}
                    className="h-4 w-4 accent-qp-accent"
                  />
                  {scope}
                </label>
              ))}
            </fieldset>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="primary" busy={saving} disabled={!name.trim() || chosen.length === 0}>
                {t("Create key")}
              </Button>
              <Button onClick={() => setCreating(false)} disabled={saving}>
                {t("Cancel")}
              </Button>
            </div>
          </form>
        )}

        {keys.length === 0 ? (
          <p className="mt-5 text-sm text-white/50">{t("No API keys yet.")}</p>
        ) : (
          <ul className="mt-5 divide-y divide-white/[0.06] overflow-hidden rounded-qp-control border border-qp-line">
            {keys.map((key) => (
              <li key={key.id} className="flex flex-col gap-2 px-4 py-3 sm:px-5">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <Badge tone={STATE_TONES[key.state]} dot>
                    {stateLabel(key)}
                  </Badge>
                  <span className="text-sm font-semibold text-white">{key.name}</span>
                  <span className="font-mono text-xs text-white/55">{key.prefix}...</span>
                  <span className="ml-auto text-xs tabular-nums text-white/50">{t.n(usage.perKey[key.id] ? Object.values(usage.perKey[key.id]).reduce((a, b) => a + b, 0) : 0, "{count} request", "{count} requests")}</span>
                </div>
                <p className="font-mono text-xs text-white/60">{key.scopes.join(", ")}</p>
                <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/45">
                  <span>{t("Created {date}", { date: when(t, key.createdAt) })}</span>
                  <span>{key.lastUsedAt ? t("Last used {date}", { date: when(t, key.lastUsedAt) }) : t("Never used")}</span>
                  {key.state === "active" && key.expiresAt && <span className="text-amber-200/90">{t("Stops working {date}", { date: when(t, key.expiresAt) })}</span>}
                </p>
                {key.state === "active" && (
                  <div className="flex flex-wrap gap-2">
                    {!key.expiresAt && allowed && (
                      <Button size="sm" onClick={() => rotate(key, true)}>
                        {t("Rotate with overlap")}
                      </Button>
                    )}
                    {allowed && (
                      <Button size="sm" onClick={() => rotate(key, false)}>
                        {t("Rotate now")}
                      </Button>
                    )}
                    <Button size="sm" variant="dangerGhost" onClick={() => revoke(key)}>
                      {t("Revoke")}
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel id="api-usage" label={t("USAGE")} title={t("Requests in the last {days} days", { days: usageDays })} description={t.n(total, "{count} request across all keys", "{count} requests across all keys")}>
        <div className="mt-5">
          <UsageBars t={t} days={usage.days} />
        </div>
      </Panel>
    </div>
  );
}
