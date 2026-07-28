import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { assertGuildManager } from "@/lib/guilds";

/** Settings for one server. Currently just the sale notification toggle. */
export async function PATCH(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const { id } = await params;
  if (!(await assertGuildManager(id, session.user.id))) return fail("Unknown server", 404);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Body must be JSON");
  }

  const data = {};
  if (typeof body?.notifyOnSale === "boolean") data.notifyOnSale = body.notifyOnSale;
  if (typeof body?.webhookUrl === "string") {
    const url = body.webhookUrl.trim();
    if (url && !url.startsWith("https://discord.com/api/webhooks/")) {
      return fail("That is not a Discord webhook URL");
    }
    data.webhookUrl = url || null;
  }
  if (body?.notifications !== undefined) {
    const n = body.notifications || {};
    // Whitelist the flags so the column can only ever hold known booleans.
    data.notifications = {
      paymentSuccess: Boolean(n.paymentSuccess),
      paymentFailed: Boolean(n.paymentFailed),
      checkoutStarted: Boolean(n.checkoutStarted),
      refund: Boolean(n.refund),
    };
  }

  if (Object.keys(data).length === 0) return fail("Nothing to update");

  const guild = await prisma.guild.update({
    where: { id },
    data,
    select: { id: true, notifyOnSale: true, webhookUrl: true, notifications: true },
  });

  return ok({ guild });
}
