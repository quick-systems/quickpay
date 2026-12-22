import { prisma } from "@/lib/prisma";
import { discordWebhookUrl } from "@/lib/discord-webhook";
import { openSecret } from "@/lib/stored-secret";

const COLORS = {
  success: 0x57f287,
  failure: 0xed4245,
  info: 0xb66dff,
};

function eventEnabled(flags, key) {
  if (key === "payoutsChanged") return true;
  if (flags && typeof flags[key] === "boolean") return flags[key];
  return key === "paymentSuccess" || key === "disputes";
}

export async function notifyGuild(guildId, eventKey, { title, description, color = "info" }) {
  try {
    const guild = await prisma.guild.findUnique({
      where: { id: guildId },
      select: { notifyOnSale: true, webhookUrl: true, notifications: true },
    });

    if (!guild || !guild.notifyOnSale) return;
    const url = discordWebhookUrl(openSecret("guildWebhookUrl", guildId, guild.webhookUrl));
    if (!url) return;
    if (!eventEnabled(guild.notifications, eventKey)) return;

    await fetch(url, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(8_000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "quickpay",
        embeds: [
          {
            title,
            description,
            color: COLORS[color] ?? COLORS.info,
            footer: { text: "quickpay" },
          },
        ],
      }),
    });
  } catch (error) {
    console.error("notifyGuild failed:", error);
  }
}
