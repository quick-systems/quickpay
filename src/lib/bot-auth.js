import { timingSafeEqual } from "node:crypto";

/**
 * Trust check for the Discord bot's server-to-server calls. The bot sends a
 * shared secret in `x-bot-secret`; without a configured BOT_SECRET, bot
 * endpoints stay closed.
 *
 * The comparison is constant time. A plain `===` bails out as soon as two
 * bytes differ, so response timing leaks how much of a guess was correct —
 * enough to recover the secret a byte at a time.
 */
export function checkBotSecret(request) {
  const secret = process.env.BOT_SECRET;
  if (!secret) return false;

  const provided = request.headers.get("x-bot-secret");
  if (typeof provided !== "string") return false;

  const a = Buffer.from(provided);
  const b = Buffer.from(secret);
  // timingSafeEqual throws on a length mismatch, so that has to be checked
  // first. The length of the configured secret is not itself sensitive.
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
