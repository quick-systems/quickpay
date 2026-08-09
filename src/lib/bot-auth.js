import { timingSafeEqual } from "node:crypto";

export function checkBotSecret(request) {
  const secret = process.env.BOT_SECRET;
  if (!secret) return false;

  const provided = request.headers.get("x-bot-secret");
  if (typeof provided !== "string") return false;

  const a = Buffer.from(provided);
  const b = Buffer.from(secret);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
