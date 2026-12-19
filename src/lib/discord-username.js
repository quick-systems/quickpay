/**
 * The account's current Discord username, as an invitation limited to a username compares it, or null for a
 * legacy name#1234 account, whose username is not unique. Kept on the user at every Discord sign-in.
 */
export function uniqueDiscordUsername(profile) {
  if (typeof profile?.username !== "string" || !profile.username) return null;
  const discriminator = profile.discriminator;
  if (discriminator != null && String(discriminator) !== "0") return null;
  return profile.username.toLowerCase();
}
