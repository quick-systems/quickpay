import { createHash, timingSafeEqual } from "node:crypto";

const digest = (value) => createHash("sha256").update(value).digest();

export function checkBotSecret(request) {
  const secret = process.env.BOT_SECRET;
  if (!secret) return false;

  const provided = request.headers.get("x-bot-secret");
  if (typeof provided !== "string") return false;

  // Both sides are hashed first, so the comparison takes the same time whatever the length of the guess.
  return timingSafeEqual(digest(provided), digest(secret));
}
