// Sale alert URLs may only point at Discord. Canary, PTB and discordapp.com copies reach the same
// API, so they are stored as https://discord.com/api/webhooks/<id>/<token>.
const DISCORD_HOSTS = new Set([
  "discord.com",
  "canary.discord.com",
  "ptb.discord.com",
  "discordapp.com",
  "canary.discordapp.com",
  "ptb.discordapp.com",
]);

const WEBHOOK_PATH = /^\/api\/(?:v\d{1,2}\/)?webhooks\/(\d{1,25})\/([A-Za-z0-9_-]{1,128})\/?$/;

export function discordWebhookUrl(value) {
  if (typeof value !== "string") return null;
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  if (!DISCORD_HOSTS.has(url.hostname.toLowerCase())) return null;
  const match = WEBHOOK_PATH.exec(url.pathname);
  if (!match) return null;
  const thread = url.searchParams.get("thread_id");
  const query = thread && /^\d{15,25}$/.test(thread) ? `?thread_id=${thread}` : "";
  return `https://discord.com/api/webhooks/${match[1]}/${match[2]}${query}`;
}
