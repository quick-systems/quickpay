import { createHmac, hkdfSync, timingSafeEqual } from "node:crypto";

// The OAuth `state` of an add-the-bot link. Discord sends it back to /dash/guilds/added with the server the bot was
// added to, and that page marks the server as having the bot. The state is signed for the signed-in user and the
// server, so only the user's own dashboard can produce a link that page accepts: a cross-site link with a made-up
// state (or the bare server id earlier links carried) changes nothing.
// The key is derived from NEXTAUTH_SECRET with HKDF under its own label, so no new secret is needed.
export const INVITE_STATE_TTL_MS = 24 * 60 * 60 * 1000;
const GUILD_ID = /^\d{15,21}$/;

function key(env) {
  const secret = String(env.NEXTAUTH_SECRET ?? "");
  if (!secret) return null;
  return Buffer.from(hkdfSync("sha256", secret, "quickpay", "quickpay bot invite state v1", 32));
}

const mac = (secret, guildId, userId, expires) =>
  createHmac("sha256", secret).update(`${guildId}.${userId}.${expires}`).digest("base64url").slice(0, 32);

/** The state for an add-the-bot link, or null when there is no key (then the link carries no state at all). */
export function inviteState(guildId, userId, now = Date.now(), env = process.env) {
  const secret = key(env);
  if (!secret || !GUILD_ID.test(String(guildId)) || !userId) return null;
  const expires = Math.floor((now + INVITE_STATE_TTL_MS) / 1000).toString(36);
  return `${guildId}.${expires}.${mac(secret, guildId, userId, expires)}`;
}

/** The server id a state was issued for to this user, or null when it is not one this app signed for them. */
export function checkInviteState(state, userId, now = Date.now(), env = process.env) {
  const secret = key(env);
  if (!secret || !userId || typeof state !== "string" || state.length > 128) return null;
  const [guildId, expires, given, ...rest] = state.split(".");
  if (rest.length || !GUILD_ID.test(guildId ?? "") || !/^[0-9a-z]{1,10}$/.test(expires ?? "") || !given) return null;
  if (parseInt(expires, 36) * 1000 < now) return null;
  const expected = Buffer.from(mac(secret, guildId, userId, expires));
  const actual = Buffer.from(given);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  return guildId;
}
