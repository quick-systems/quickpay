import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { assertGuildManager } from "@/lib/guilds";

/** Posts a sample embed to the guild's webhook so sellers can verify setup. */
export async function POST(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const { id } = await params;
  if (!(await assertGuildManager(id, session.user.id))) return fail("Unknown server", 404);

  const guild = await prisma.guild.findUnique({
    where: { id },
    select: { webhookUrl: true },
  });

  const url = guild?.webhookUrl;
  if (!url || !url.startsWith("https://discord.com/api/webhooks/")) {
    return fail("Add a Discord webhook URL and save it first.");
  }

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "quickpay",
        embeds: [
          {
            title: "Test notification",
            description: "If you can see this, your sale alerts are wired up correctly.",
            color: 0xb66dff,
            footer: { text: "quickpay" },
          },
        ],
      }),
    });

    if (!res.ok) return fail("Discord rejected the webhook. Check the URL.", 502);
  } catch {
    return fail("Could not reach Discord. Try again.", 502);
  }

  return ok({ sent: true });
}
