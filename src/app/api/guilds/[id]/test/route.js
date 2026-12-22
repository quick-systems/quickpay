import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { assertGuildManager } from "@/lib/guilds";
import { rateLimit } from "@/lib/rate-limit";
import { discordWebhookUrl } from "@/lib/discord-webhook";
import { openSecret } from "@/lib/stored-secret";

const TEST_LIMITS = (userId, guildId) => [
  [`webhook-test:user:${userId}`, 5, 60_000],
  [`webhook-test:guild:${guildId}`, 10, 60 * 60_000],
];

export async function POST(request, { params }) {
  const session = await getSession();
  if (!session?.user?.id) return fail("Not signed in", 401);

  const { id } = await params;
  if (!(await assertGuildManager(id, session.user.id))) return fail("Unknown server", 404);

  const guild = await prisma.guild.findUnique({
    where: { id },
    select: { webhookUrl: true },
  });

  const url = discordWebhookUrl(openSecret("guildWebhookUrl", id, guild?.webhookUrl));
  if (!url) {
    return fail("Add a Discord webhook URL and save it first.");
  }

  for (const [key, limit, windowMs] of TEST_LIMITS(session.user.id, id)) {
    const result = await rateLimit(key, { limit, windowMs, failClosed: true });
    if (!result.ok) return fail("Too many test messages. Wait a few minutes and try again.", 429);
  }

  try {
    const res = await fetch(url, {
      method: "POST",
      signal: AbortSignal.timeout(8_000),
      redirect: "error",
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
