import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { getT } from "@/lib/i18n-server";
import { msg } from "@/lib/i18n";
import { ROLE_LABELS, ROLE_SUMMARIES, hashInviteToken, inviteProblem, looksLikeInviteToken } from "@/lib/team";
import TeamJoin from "@/components/dash/TeamJoin";
import { PageHeader } from "@/components/dash/ui";
import { Notice } from "@/components/ui/controls";

export const dynamic = "force-dynamic";

const PROBLEMS = {
  unknown: msg("This invitation link is not valid"),
  revoked: msg("This invitation was revoked"),
  used: msg("This invitation was already used"),
  expired: msg("This invitation has expired. Ask for a new one."),
  own: msg("You cannot join your own team"),
  username: msg("This invitation is for a different Discord account"),
};

// The token is in the path because sign-in keeps the path, not the query, when it sends people back.
export default async function TeamJoinPage({ params }) {
  const user = await requireUser();
  const t = await getT();
  const { token } = await params;
  const invite = looksLikeInviteToken(token)
    ? await prisma.teamInvite.findUnique({
        where: { tokenHash: hashInviteToken(token) },
        select: { sellerId: true, role: true, discordUsername: true, expiresAt: true, acceptedAt: true, revokedAt: true, seller: { select: { name: true, deletedAt: true } } },
      })
    : null;
  const problem = invite?.seller?.deletedAt ? "unknown" : inviteProblem(invite, user);

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
      <PageHeader eyebrow={t("TEAM INVITATION")} title={problem ? t("Invitation not available") : t("Join {name}'s team", { name: invite.seller.name || t("a seller") })} />
      {problem ? (
        <Notice tone="warning" title={t(PROBLEMS[problem])}>
          {/* The username is stored at sign-in, so an account signed in before that has none yet. */}
          {problem === "username" && !user.discordUsername
            ? t("Sign out and sign in again with Discord so quickpay can confirm your username, then open this link again.")
            : t("Ask the account owner for a new invitation link.")}
        </Notice>
      ) : (
        <TeamJoin token={token} role={t(ROLE_LABELS[invite.role])} summary={t(ROLE_SUMMARIES[invite.role])} expiresAt={invite.expiresAt.toISOString()} />
      )}
    </div>
  );
}
