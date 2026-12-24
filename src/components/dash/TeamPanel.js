"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";

import { useToast } from "@/components/ToastContext";
import { usePopup } from "@/components/PopupContext";
import { Badge, Button, Field } from "@/components/ui/controls";
import { inputClass } from "@/components/ui/styles";
import { Panel } from "@/components/dash/ui";
import { useSetup } from "@/components/dash/setup/useSetup";
import { useT } from "@/components/i18n/I18nProvider";

async function call(url, method, body) {
  const res = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  return res.json().catch(() => ({ error: true }));
}

function InviteForm({ roles, onCreated, onCancel }) {
  const t = useT();
  const { toast } = useToast();
  const [role, setRole] = useState("viewer");
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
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
          <select id={id} aria-describedby={describedBy} className={inputClass} value={role} onChange={(event) => setRole(event.target.value)} disabled={busy}>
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
          <input id={id} aria-describedby={describedBy} className={inputClass} value={username} onChange={(event) => setUsername(event.target.value)} maxLength={33} autoComplete="off" placeholder="username" disabled={busy} />
        )}
      </Field>
      {error && (
        <p role="alert" className="text-sm font-medium text-red-400 md:col-span-2">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2 md:col-span-2">
        <Button type="submit" variant="primary" busy={busy}>
          {t("Create invitation link")}
        </Button>
        <Button onClick={onCancel} disabled={busy}>
          {t("Cancel")}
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
        className="flex items-center gap-2 rounded text-qp-hint max-md:min-h-10 font-semibold text-qp-text-2 outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-qp-accent/50"
      >
        {custom ? t("Custom permissions") : t("Permissions: the role's defaults")}
        {!allowed && <Badge tone="accent">{t("Network")}</Badge>}
      </button>
      {open && (
        <div id={`perms-${member.id}`} className="mt-3 border-l-2 border-white/10 pl-4">
          {!allowed && (
            <p className="mb-3 text-qp-hint text-qp-text-2">
              {t("On Network you can choose exactly what each member can do, instead of the role's defaults.")}{" "}
              <Link href="/dash/account#plan" className="font-semibold text-qp-accent-text underline-offset-4 hover:underline">
                {t("See plans")}
              </Link>
            </p>
          )}
          {ignored && (
            <p className="mb-3 text-qp-hint text-amber-300">{t("Saved custom permissions are not used on your plan. The role's defaults apply.")}</p>
          )}
          <fieldset disabled={!allowed || busy}>
            <legend className="sr-only">{t("Permissions for {name}", { name: member.name })}</legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {permissions.map((item) => {
                const checked = allowed ? chosen.has(item.value) : member.effective.includes(item.value);
                return (
                  <label key={item.value} className="flex items-center gap-2 text-sm text-qp-text max-md:min-h-10">
                    <input type="checkbox" className="h-4 w-4 accent-qp-accent" checked={checked} onChange={() => toggle(item.value)} />
                    {item.label}
                  </label>
                );
              })}
            </div>
          </fieldset>
          <p className="mt-3 text-qp-hint text-qp-text-3">{t("Billing, payouts, Stripe, the team and deleting the account always stay with you.")}</p>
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
  const invite = useSetup("invite");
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
      {link ? (
        <Panel tone="accent" title={t("Invitation link (shown once)")} description={t("It works once and expires in 7 days. Anyone with the link can join unless you named a Discord username.")}>
          <div className="mt-4 flex flex-wrap gap-2">
            <input readOnly value={link} aria-label={t("Invitation link")} className={`${inputClass} min-w-0 flex-1 basis-56 font-mono`} onFocus={(event) => event.target.select()} />
            <Button variant="primary" onClick={copy}>
              {t("Copy")}
            </Button>
            <Button onClick={() => setLink("")}>{t("Done")}</Button>
          </div>
        </Panel>
      ) : (
        invite.open &&
        !full && (
          <Panel id="team-invite" title={t("Invite someone")}>
            <InviteForm
              roles={roles}
              onCancel={invite.close}
              onCreated={(url) => {
                setLink(url);
                invite.close();
              }}
            />
          </Panel>
        )
      )}

      <Panel
        id="team-members"
        title={owner.limit === 0 ? t("Team access comes with Pro and Network") : t("Members")}
        description={
          owner.limit === 0
            ? t("Pro includes 3 team members and Network 15. Each member signs in with their own Discord account.")
            : full
              ? t("Every seat is taken or invited. Remove someone or revoke an invitation to invite again.")
              : t("{used} of {limit} seats used", { used, limit: owner.limit })
        }
      >
        {owner.members.length > 0 && (
          <ul className="mt-3 divide-y divide-white/[0.06]">
            {owner.members.map((member) => (
              <li key={member.id} className="flex flex-wrap items-center gap-3 py-4 last:pb-0">
                <div className="min-w-0 flex-1 basis-40">
                  <p className="truncate text-sm font-semibold text-qp-text">{member.name}</p>
                  {member.username && <p className="truncate text-qp-hint text-qp-text-3">@{member.username}</p>}
                </div>
                {member.paused && (
                  <Badge tone="warning" dot>
                    {t("Paused: no seat on your plan")}
                  </Badge>
                )}
                <label className="sr-only" htmlFor={`role-${member.id}`}>
                  {t("Role for {name}", { name: member.name })}
                </label>
                <select id={`role-${member.id}`} className={`${inputClass} w-auto!`} value={member.role} onChange={(event) => changeRole(member, event.target.value)}>
                  {roles.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
                <Button variant="dangerGhost" onClick={() => remove(member)}>
                  {t("Remove")}
                </Button>
                <MemberPermissions key={`${member.role}:${member.stored.join(",")}`} member={member} permissions={permissions} allowed={owner.customPermissions} />
              </li>
            ))}
          </ul>
        )}
        {owner.invites.length > 0 && (
          <div className="mt-5 border-t border-white/[0.06] pt-5">
            <h3 className="text-sm font-semibold text-qp-text">{t("Open invitations")}</h3>
            <p className="mt-0.5 text-qp-hint text-qp-text-3">{t("Open invitations count as seats until they are used, revoked or expire.")}</p>
            <ul className="mt-2 divide-y divide-white/[0.06]">
              {owner.invites.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3 text-sm last:pb-0">
                  <span className="font-semibold text-qp-text">{roles.find((role) => role.value === item.role)?.label}</span>
                  <span className="text-qp-text-2">{item.discordUsername ? `@${item.discordUsername}` : t("Anyone with the link")}</span>
                  <span className="text-qp-hint text-qp-text-3">{t("Expires {date}", { date: t.date(item.expiresAt, { dateStyle: "medium" }) })}</span>
                  <Button size="sm" className="ml-auto" onClick={() => revoke(item)}>
                    {t("Revoke")}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Panel>

      <Panel id="team-roles" title={t("What each role can do")}>
        <dl className="mt-2 divide-y divide-white/[0.06] text-sm">
          {roles.map((item) => (
            <div key={item.value} className="grid grid-cols-1 gap-x-6 gap-y-0.5 py-3 last:pb-0 sm:grid-cols-[10rem_minmax(0,1fr)]">
              <dt className="font-semibold text-qp-text">{item.label}</dt>
              <dd className="text-qp-text-2">{item.summary}</dd>
            </div>
          ))}
        </dl>
      </Panel>

      {owner.events.length > 0 && (
        <Panel id="team-activity" title={t("Recent team activity")} description={t("Kept for a year.")}>
          <ul className="mt-3 flex flex-col gap-2 text-sm">
            {owner.events.map((event) => (
              <li key={event.id} className="flex flex-wrap gap-x-2 text-qp-text-2">
                <span className="text-qp-hint tabular-nums text-qp-text-3">{t.date(event.at, { dateStyle: "medium", timeStyle: "short" })}</span>
                <span className="font-medium text-qp-text">{event.actor ?? t("Someone")}</span>
                <span>{event.text}</span>
                {event.target && event.target !== event.actor && <span className="text-qp-text-2">{event.target}</span>}
                {event.detail && <span className="text-qp-text-2">{event.detail}</span>}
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
      {!own && <p className="text-sm text-qp-text-2">{t("Switch to your own account to manage your own team.")}</p>}
      {teams.length > 0 && (
        <Panel id="my-teams" title={t("Accounts you work in")}>
          <ul className="mt-2 divide-y divide-white/[0.06]">
            {teams.map((team) => (
              <li key={team.id} className="flex flex-wrap items-center gap-3 py-3 text-sm last:pb-0">
                <span className="font-semibold text-qp-text">{team.sellerName || t("Team account")}</span>
                <Badge>{team.roleLabel}</Badge>
                <Button size="sm" className="ml-auto" onClick={() => leave(team)}>
                  {t("Leave")}
                </Button>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}
