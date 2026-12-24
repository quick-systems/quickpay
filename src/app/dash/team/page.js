import Link from "next/link";

import { prisma } from "@/lib/prisma";
import { currentWorkspace } from "@/lib/workspace";
import { getT } from "@/lib/i18n-server";
import { msg } from "@/lib/i18n";
import { PLAN_FIELDS, quickpayLimits } from "@/lib/plan-features";
import { PERMISSIONS, PERMISSION_LABELS, ROLE_LABELS, ROLE_SUMMARIES, TEAM_ROLES, customPermissionsAllowed, effectivePermissions, permissionsOf, seatState, workspacesOf } from "@/lib/team";
import TeamPanel from "@/components/dash/TeamPanel";
import SetupStart from "@/components/dash/setup/SetupStart";
import { PageHeader, primaryLinkClass } from "@/components/dash/ui";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Team") };
}

const EVENT_LABELS = {
  "invite.created": msg("Invitation created"),
  "invite.revoked": msg("Invitation revoked"),
  "member.joined": msg("Joined the team"),
  "member.role_changed": msg("Role changed"),
  "member.permissions_changed": msg("Permissions changed"),
  "customer.exported": msg("Exported a customer's data"),
  "customer.erased": msg("Erased a customer's personal data"),
  "member.removed": msg("Removed from the team"),
  "member.left": msg("Left the team"),
  "sale.refund": msg("Refunded a sale"),
  "subscription.change": msg("Changed a subscription"),
  "affiliate.referral_flag": msg("Flagged an affiliate sale"),
  "affiliate.referral_unflag": msg("Cleared the flag on an affiliate sale"),
};

export default async function TeamPage() {
  const workspace = await currentWorkspace();
  const { user } = workspace;
  const t = await getT();
  const memberships = await workspacesOf(prisma, user.id);
  const myRows = await prisma.teamMember.findMany({ where: { userId: user.id }, select: { id: true, sellerId: true } });
  const membershipIds = new Map(myRows.map((row) => [row.sellerId, row.id]));
  const teams = memberships.map((team) => ({ id: membershipIds.get(team.sellerId), sellerName: team.sellerName, role: team.role, roleLabel: t(ROLE_LABELS[team.role]) }));

  let owner = null;
  if (workspace.own) {
    const now = new Date();
    const [seller, members, invites, events] = await Promise.all([
      prisma.user.findUnique({ where: { id: user.id }, select: PLAN_FIELDS }),
      prisma.teamMember.findMany({
        where: { sellerId: user.id },
        orderBy: { createdAt: "asc" },
        select: { id: true, role: true, permissions: true, createdAt: true, user: { select: { name: true, discordUsername: true, image: true } } },
      }),
      prisma.teamInvite.findMany({
        where: { sellerId: user.id, acceptedAt: null, revokedAt: null, expiresAt: { gt: now } },
        orderBy: { createdAt: "desc" },
        select: { id: true, role: true, discordUsername: true, expiresAt: true },
      }),
      prisma.teamEvent.findMany({
        where: { sellerId: user.id },
        orderBy: { createdAt: "desc" },
        take: 30,
        select: { id: true, action: true, createdAt: true, detail: true, actor: { select: { name: true } }, target: { select: { name: true } } },
      }),
    ]);
    const seats = seatState(members, seller);
    owner = {
      limit: quickpayLimits(seller).teamMembers,
      customPermissions: customPermissionsAllowed(seller),
      members: members.map((member) => ({
        id: member.id,
        name: member.user.name || member.user.discordUsername || t("Discord user"),
        username: member.user.discordUsername,
        role: member.role,
        // What the member can do now, and the set the owner stored (kept, but ignored below Network).
        effective: effectivePermissions(member, seller).permissions,
        stored: member.permissions ?? [],
        roleDefaults: permissionsOf(member.role),
        paused: seats.paused.has(member.id),
        since: member.createdAt.toISOString(),
      })),
      invites: invites.map((invite) => ({ ...invite, expiresAt: invite.expiresAt.toISOString() })),
      events: events.map((event) => ({
        id: event.id,
        at: event.createdAt.toISOString(),
        text: t(EVENT_LABELS[event.action] ?? event.action),
        actor: event.actor?.name ?? null,
        target: event.target?.name ?? null,
        detail: event.action === "member.role_changed" && event.detail?.to ? t(ROLE_LABELS[event.detail.to] ?? event.detail.to) : null,
      })),
    };
  }

  const roles = TEAM_ROLES.map((role) => ({ value: role, label: t(ROLE_LABELS[role]), summary: t(ROLE_SUMMARIES[role]) }));
  const permissions = PERMISSIONS.map((permission) => ({ value: permission, label: t(PERMISSION_LABELS[permission]) }));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={workspace.own ? t("Team") : t("Your teams")}
        description={workspace.own ? t("People who work in your account with their own Discord login. Payouts and billing stay with you.") : null}
        actions={
          owner &&
          (owner.limit === 0 ? (
            <Link href="/dash/account#plan" className={primaryLinkClass}>
              {t("See plans")}
            </Link>
          ) : (
            owner.members.length + owner.invites.length < owner.limit && <SetupStart flow="invite">{t("Invite someone")}</SetupStart>
          ))
        }
      />
      <TeamPanel owner={owner} teams={teams} roles={roles} permissions={permissions} own={workspace.own} />
    </div>
  );
}
