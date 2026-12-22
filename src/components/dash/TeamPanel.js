"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";

import { useToast } from "@/components/ToastContext";
import { usePopup } from "@/components/PopupContext";
import { Badge, Button, Field } from "@/components/ui/controls";
import { inputClass } from "@/components/ui/styles";
import { Empty, Panel } from "@/components/dash/ui";
import { useT } from "@/components/i18n/I18nProvider";

async function call(url, method, body) {
  const res = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  return res.json().catch(() => ({ error: true }));
}

function InviteForm({ roles, disabled, onCreated }) {
  const t = useT();
  const { toast } = useToast();
  const [role, setRole] = useState("viewer");
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    if (busy || disabled) return;
    setBusy(true);
    setError("");
    try {
      const data = await call("/api/team/invites", "POST", { role, discordUsername: username || null });
      if (data.error) setError(t.api(data.message, "Try again in a moment."));
      else {
        setUsername("");
        onCreated(data.url);
        toast(t("Invitation created"), t("Copy the link now: it is shown only once."), { type: "success" });
      }
    } catch {
      setError(t("Check your connection and try again."));
    }
    setBusy(false);
  }

  const summary = roles.find((item) => item.value === role)?.summary;
  return (
    <form onSubmit={submit} className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
      <Field label={t("Role")} hint={summary}>
        {({ id, describedBy }) => (
          <select id={id} aria-describedby={describedBy} className={inputClass} value={role} onChange={(event) => setRole(event.target.value)} disabled={disabled || busy}>
            {roles.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label={t("Discord username")} optional hint={t("Only this Discord account can use the link. Leave empty to let whoever opens it first join.")}>
        {({ id, describedBy }) => (
          <input id={id} aria-describedby={describedBy} className={inputClass} value={username} onChange={(event) => setUsername(event.target.value)} maxLength={33} autoComplete="off" placeholder="username" disabled={disabled || busy} />
        )}
      </Field>
      {error && (
        <p role="alert" className="text-sm font-medium text-red-400 md:col-span-2">
          {error}
        </p>
      )}
      <div className="md:col-span-2">
        <Button type="submit" variant="primary" busy={busy} disabled={disabled}>
          {t("Create invitation link")}
        </Button>
      </div>
    </form>
  );
}

/**
 * A member's own permissions (Network). Below Network the boxes show the role's defaults and cannot change;
 * a set saved earlier is kept but not used, and can be cleared. The server checks the plan as well.
 */
function MemberPermissions({ member, permissions, allowed }) {
  const t = useT();
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState(() => new Set(member.stored.length > 0 ? member.stored : member.roleDefaults));
  const [busy, setBusy] = useState(false);
  const custom = allowed && member.stored.length > 0;
  const ignored = !allowed && member.stored.length > 0;

  async function save(list) {
    if (busy) return;
    setBusy(true);
    try {
      const data = await call(`/api/team/members/${encodeURIComponent(member.id)}`, "PATCH", { permissions: list });
      if (data.error) toast(t("Could not change the permissions"), data.code === "plan_feature" ? t("Custom permissions come with Network.") : t.api(data.message, "Try again in a moment."), { type: "error" });
      else {
        toast(t("Permissions changed"), t("{name} has the new permissions from their next click.", { name: member.name }), { type: "success" });
        if (list.length === 0) setChosen(new Set(member.roleDefaults));
        router.refresh();
      }
    } catch {
      toast(t("Could not change the permissions"), t("Check your connection and try again."), { type: "error" });
    }
    setBusy(false);
  }

  const toggle = (value) =>
    setChosen((current) => {
      const next = new Set(current);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      return next;
    });

  return (
    <div className="basis-full">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`perms-${member.id}`}
        onClick={() => setOpen((value) => !value)}
        className="flex items-center gap-2 rounded text-xs font-semibold text-white/60 outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-qp-accent/50"
      >
        {custom ? t("Custom permissions") : t("Permissions: the role's defaults")}
        <Badge tone="accent">Network</Badge>
      </button>
      {open && (
        <div id={`perms-${member.id}`} className="mt-3 rounded-qp-control border border-qp-line p-3">
          {!allowed && (
            <p className="mb-3 text-xs text-white/55">
              {t("On Network you can choose exactly what each member can do, instead of the role's defaults.")}{" "}
              <Link href="/dash/account#plan" className="font-semibold text-qp-accent-text underline-offset-4 hover:underline">
                {t("See plans")}
              </Link>
            </p>
          )}
          {ignored && (
            <p className="mb-3 text-xs text-amber-300">{t("Saved custom permissions are not used on your plan. The role's defaults apply.")}</p>
          )}
          <fieldset disabled={!allowed || busy}>
            <legend className="sr-only">{t("Permissions for {name}", { name: member.name })}</legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {permissions.map((item) => {
                const checked = allowed ? chosen.has(item.value) : member.effective.includes(item.value);
                return (
                  <label key={item.value} className="flex items-center gap-2 text-xs text-white/75">
                    <input type="checkbox" className="h-4 w-4 accent-qp-accent" checked={checked} onChange={() => toggle(item.value)} />
                    {item.label}
                  </label>
                );
              })}
            </div>
          </fieldset>
          <p className="mt-3 text-[11px] text-white/45">{t("Billing, payouts, Stripe, the team and deleting the account always stay with you.")}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {allowed && (
              <Button size="sm" variant="primary" busy={busy} disabled={chosen.size === 0} onClick={() => save([...chosen])}>
                {t("Save permissions")}
              </Button>
            )}
            {member.stored.length > 0 && (
              <Button size="sm" busy={busy} onClick={() => save([])}>
                {t("Use the role's defaults")}
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function OwnerTeam({ owner, roles, permissions }) {
  const t = useT();
  const router = useRouter();
  const { toast } = useToast();
  const { confirm } = usePopup();
  const [link, setLink] = useState("");
  const used = owner.members.length + owner.invites.length;
  const full = owner.limit === 0 || used >= owner.limit;

  async function changeRole(member, role) {
    const data = await call(`/api/team/members/${encodeURIComponent(member.id)}`, "PATCH", { role });
    if (data.error) toast(t("Could not change the role"), t.api(data.message, "Try again in a moment."), { type: "error" });
    else {
      toast(t("Role changed"), t("{name} has the new role from their next click.", { name: member.name }), { type: "success" });
      router.refresh();
    }
  }

  const remove = (member) =>
    confirm({
      title: t("Remove {name} from the team?", { name: member.name }),
      description: t("They lose access to your account at once. Their own quickpay account is not affected."),
      confirmText: t("Remove"),
      cancelText: t("Keep them"),
      destructive: true,
      onConfirm: async () => {
        const data = await call(`/api/team/members/${encodeURIComponent(member.id)}`, "DELETE");
        if (data.error) throw new Error(t.api(data.message, "Try again in a moment."));
        toast(t("Removed from the team"), member.name);
        router.refresh();
      },
    });

  async function revoke(invite) {
    const data = await call(`/api/team/invites/${encodeURIComponent(invite.id)}`, "DELETE");
    if (data.error) toast(t("Could not revoke the invitation"), t.api(data.message, "Try again in a moment."), { type: "error" });
    else {
      toast(t("Invitation revoked"), t("The link no longer works."), { type: "success" });
      router.refresh();
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      toast(t("Link copied"), t("Send it to the person you invite."), { type: "success" });
    } catch {
      toast(t("Could not copy"), t("Select the link and copy it yourself."), { type: "error" });
    }
  }

  return (
    <>
      <Panel
        id="team-members"
        label={t("MEMBERS")}
        title={owner.limit === 0 ? t("Team access comes with Pro and Network") : t("{used} of {limit} seats used", { used, limit: owner.limit })}
        description={owner.limit === 0 ? t("Pro includes 3 team members and Network 15. Each member signs in with their own Discord account.") : t("Open invitations count as seats until they are used, revoked or expire.")}
        actions={
          owner.limit === 0 ? (
            <Link href="/dash/account#plan" className="text-sm font-semibold text-qp-accent-text underline-offset-4 hover:underline">
              {t("See plans")}
            </Link>
          ) : null
        }
      >
        {owner.members.length > 0 && (
          <ul className="mt-5 divide-y divide-white/[0.06] rounded-qp-control border border-qp-line">
            {owner.members.map((member) => (
              <li key={member.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-white">{member.name}</p>
                  {member.username && <p className="truncate text-xs text-white/45">@{member.username}</p>}
                </div>
                {member.paused && (
                  <Badge tone="warning" dot>
                    {t("Paused: no seat on your plan")}
                  </Badge>
                )}
                <label className="sr-only" htmlFor={`role-${member.id}`}>
                  {t("Role for {name}", { name: member.name })}
                </label>
                <select id={`role-${member.id}`} className={`${inputClass} w-auto`} value={member.role} onChange={(event) => changeRole(member, event.target.value)}>
                  {roles.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
                <Button size="sm" variant="danger" onClick={() => remove(member)}>
                  {t("Remove")}
                </Button>
                <MemberPermissions key={`${member.role}:${member.stored.join(",")}`} member={member} permissions={permissions} allowed={owner.customPermissions} />
              </li>
            ))}
          </ul>
        )}
        {owner.limit > 0 && <InviteForm roles={roles} disabled={full} onCreated={setLink} />}
        {full && owner.limit > 0 && <p className="mt-3 text-xs text-white/50">{t("Every seat is taken or invited. Remove someone or revoke an invitation to invite again.")}</p>}
        {link && (
          <div className="mt-5 rounded-qp-control border border-qp-accent/40 bg-qp-accent/[0.08] p-4">
            <p className="text-sm font-semibold text-white">{t("Invitation link (shown once)")}</p>
            <p className="mt-1 text-xs text-white/55">{t("It works once and expires in 7 days. Anyone with the link can join unless you named a Discord username.")}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <input readOnly value={link} aria-label={t("Invitation link")} className={`${inputClass} min-w-0 flex-1 font-mono text-xs`} onFocus={(event) => event.target.select()} />
              <Button onClick={copy}>{t("Copy")}</Button>
            </div>
          </div>
        )}
        {owner.invites.length > 0 && (
          <div className="mt-6">
            <h3 className="text-sm font-semibold text-white">{t("Open invitations")}</h3>
            <ul className="mt-2 divide-y divide-white/[0.06] rounded-qp-control border border-qp-line">
              {owner.invites.map((invite) => (
                <li key={invite.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                  <span className="font-semibold text-white">{roles.find((item) => item.value === invite.role)?.label}</span>
                  <span className="text-white/50">{invite.discordUsername ? `@${invite.discordUsername}` : t("Anyone with the link")}</span>
                  <span className="text-xs text-white/40">{t("Expires {date}", { date: t.date(invite.expiresAt, { dateStyle: "medium" }) })}</span>
                  <Button size="sm" className="ml-auto" onClick={() => revoke(invite)}>
                    {t("Revoke")}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Panel>

      <Panel id="team-roles" label={t("ROLES")} title={t("What each role can do")}>
        <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {roles.map((item) => (
            <div key={item.value} className="rounded-qp-control border border-qp-line p-3">
              <dt className="text-sm font-semibold text-white">{item.label}</dt>
              <dd className="mt-1 text-xs text-white/55">{item.summary}</dd>
            </div>
          ))}
        </dl>
      </Panel>

      {owner.events.length > 0 && (
        <Panel id="team-activity" label={t("ACTIVITY")} title={t("Recent team activity")} description={t("Kept for a year.")}>
          <ul className="mt-4 flex flex-col gap-2 text-sm">
            {owner.events.map((event) => (
              <li key={event.id} className="flex flex-wrap gap-x-2 text-white/70">
                <span className="text-xs tabular-nums text-white/40">{t.date(event.at, { dateStyle: "medium", timeStyle: "short" })}</span>
                <span className="font-medium text-white">{event.actor ?? t("Someone")}</span>
                <span>{event.text}</span>
                {event.target && event.target !== event.actor && <span className="text-white/55">{event.target}</span>}
                {event.detail && <span className="text-white/55">{event.detail}</span>}
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}

export default function TeamPanel({ owner, teams, roles, permissions = [], own }) {
  const t = useT();
  const router = useRouter();
  const { toast } = useToast();
  const { confirm } = usePopup();

  const leave = (team) =>
    confirm({
      title: t("Leave {name}'s team?", { name: team.sellerName || t("Team account") }),
      description: t("You lose access to their account. Only the owner can invite you again."),
      confirmText: t("Leave team"),
      cancelText: t("Stay"),
      destructive: true,
      onConfirm: async () => {
        const data = await call(`/api/team/members/${encodeURIComponent(team.id)}`, "DELETE");
        if (data.error) throw new Error(t.api(data.message, "Try again in a moment."));
        toast(t("You left the team"), team.sellerName || "");
        router.push("/dash");
        router.refresh();
      },
    });

  return (
    <>
      {own && owner && <OwnerTeam owner={owner} roles={roles} permissions={permissions} />}
      {!own && <p className="text-sm text-white/55">{t("Switch to your own account to manage your own team.")}</p>}
      <Panel id="my-teams" label={t("YOUR TEAMS")} title={t("Accounts you work in")}>
        {teams.length === 0 ? (
          <div className="mt-4">
            <Empty title={t("You are not on another team")}>{t("When a seller invites you, open their link while signed in to join.")}</Empty>
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-white/[0.06] rounded-qp-control border border-qp-line">
            {teams.map((team) => (
              <li key={team.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                <span className="font-semibold text-white">{team.sellerName || t("Team account")}</span>
                <Badge>{team.roleLabel}</Badge>
                <Button size="sm" className="ml-auto" onClick={() => leave(team)}>
                  {t("Leave")}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
