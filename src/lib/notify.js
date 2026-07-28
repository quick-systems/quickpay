import { prisma } from "@/lib/prisma";

const COLORS = {
  success: 0x57f287,
  failure: 0xed4245,
  info: 0xb66dff,
};

/**
 * Whether a per-event notification is on. When the guild has never saved its
 * preferences, only "New sale" is on by default; everything else is opt-in.
 */
function eventEnabled(flags, key) {
  if (flags && typeof flags[key] === "boolean") return flags[key];
  return key === "paymentSuccess";
}

/**
 * Post an embed to a guild's Discord webhook, respecting its master toggle and
 * per-event flags. Best-effort: a webhook failure never breaks the caller.
 */
export async function notifyGuild(guildId, eventKey, { title, description, color = "info" }) {
  try {
    const guild = await prisma.guild.findUnique({
      where: { id: guildId },
      select: { notifyOnSale: true, webhookUrl: true, notifications: true },
    });

    if (!guild || !guild.notifyOnSale || !guild.webhookUrl) return;
    if (!guild.webhookUrl.startsWith("https://discord.com/api/webhooks/")) return;
    if (!eventEnabled(guild.notifications, eventKey)) return;

    await fetch(guild.webhookUrl, {
      method: "POST",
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
