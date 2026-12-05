export const DANGEROUS_PERMISSIONS = {
  ADMINISTRATOR: 1n << 3n,
  KICK_MEMBERS: 1n << 1n,
  BAN_MEMBERS: 1n << 2n,
  MANAGE_CHANNELS: 1n << 4n,
  MANAGE_GUILD: 1n << 5n,
  VIEW_AUDIT_LOG: 1n << 7n,
  MANAGE_MESSAGES: 1n << 13n,
  MENTION_EVERYONE: 1n << 17n,
  MUTE_MEMBERS: 1n << 22n,
  DEAFEN_MEMBERS: 1n << 23n,
  MOVE_MEMBERS: 1n << 24n,
  MANAGE_NICKNAMES: 1n << 27n,
  MANAGE_ROLES: 1n << 28n,
  MANAGE_WEBHOOKS: 1n << 29n,
  MANAGE_GUILD_EXPRESSIONS: 1n << 30n,
  MANAGE_THREADS: 1n << 34n,
  MANAGE_EVENTS: 1n << 33n,
  MODERATE_MEMBERS: 1n << 40n,
  VIEW_CREATOR_MONETIZATION_ANALYTICS: 1n << 41n,
  MANAGE_GUILD_EXPRESSIONS_CREATE: 1n << 43n,
  MANAGE_EVENTS_CREATE: 1n << 44n,
  PRIORITY_SPEAKER: 1n << 8n,
  VIEW_GUILD_INSIGHTS: 1n << 19n,
  SET_VOICE_CHANNEL_STATUS: 1n << 48n,
  PIN_MESSAGES: 1n << 51n,
  BYPASS_SLOWMODE: 1n << 52n,
};

const LABELS = {
  ADMINISTRATOR: "Administrator",
  KICK_MEMBERS: "Kick Members",
  BAN_MEMBERS: "Ban Members",
  MANAGE_CHANNELS: "Manage Channels",
  MANAGE_GUILD: "Manage Server",
  VIEW_AUDIT_LOG: "View Audit Log",
  MANAGE_MESSAGES: "Manage Messages",
  MENTION_EVERYONE: "Mention @everyone",
  MUTE_MEMBERS: "Mute Members",
  DEAFEN_MEMBERS: "Deafen Members",
  MOVE_MEMBERS: "Move Members",
  MANAGE_NICKNAMES: "Manage Nicknames",
  MANAGE_ROLES: "Manage Roles",
  MANAGE_WEBHOOKS: "Manage Webhooks",
  MANAGE_GUILD_EXPRESSIONS: "Manage Expressions",
  MANAGE_THREADS: "Manage Threads",
  MANAGE_EVENTS: "Manage Events",
  MODERATE_MEMBERS: "Timeout Members",
  VIEW_CREATOR_MONETIZATION_ANALYTICS: "View Monetization Analytics",
  MANAGE_GUILD_EXPRESSIONS_CREATE: "Create Expressions",
  MANAGE_EVENTS_CREATE: "Create Events",
  PRIORITY_SPEAKER: "Priority Speaker",
  VIEW_GUILD_INSIGHTS: "View Server Insights",
  SET_VOICE_CHANNEL_STATUS: "Set Voice Channel Status",
  PIN_MESSAGES: "Pin Messages",
  BYPASS_SLOWMODE: "Bypass Slowmode",
};

export const DANGEROUS_MASK = Object.values(DANGEROUS_PERMISSIONS).reduce((all, bit) => all | bit, 0n);

function toBits(permissions) {
  try {
    return BigInt(permissions ?? "0");
  } catch {
    return DANGEROUS_MASK;
  }
}

export function dangerousPermissionNames(permissions) {
  const bits = toBits(permissions);
  return Object.entries(DANGEROUS_PERMISSIONS)
    .filter(([, bit]) => (bits & bit) === bit)
    .map(([key]) => LABELS[key] ?? key);
}

export function roleProblem(role, { guildId, botPosition } = {}) {
  if (!role) return "That role no longer exists in the server.";
  if (role.id === guildId) return "@everyone cannot be sold.";
  if (role.managed) return "This role is managed by an integration or bot and cannot be assigned.";

  const risky = dangerousPermissionNames(role.permissions);
  if (risky.length > 0) {
    return `This role has staff permissions (${risky.slice(0, 3).join(", ")}${risky.length > 3 ? ", ..." : ""}), so it cannot be sold.`;
  }

  const inChannels = role.channelPermissions === undefined ? [] : dangerousPermissionNames(role.channelPermissions);
  if (inChannels.length > 0) {
    return `This role has staff permissions in some channels (${inChannels.slice(0, 3).join(", ")}${inChannels.length > 3 ? ", ..." : ""}), so it cannot be sold.`;
  }

  if (typeof botPosition === "number" && Number(role.position) >= botPosition) {
    return "The bot's role sits below this one, so it cannot hand it out. Drag the quickpay role above it in Server Settings, Roles.";
  }

  return null;
}

export function normaliseRoles(input) {
  if (!Array.isArray(input)) return [];
  return input
    .slice(0, 250)
    .filter((role) => role && /^\d{5,25}$/.test(String(role.id)))
    .map((role) => ({
      id: String(role.id),
      name: String(role.name ?? "").slice(0, 100),
      color: Number.isFinite(Number(role.color)) ? Number(role.color) : 0,
      position: Number.isFinite(Number(role.position)) ? Number(role.position) : 0,
      managed: Boolean(role.managed),
      permissions: /^\d{1,25}$/.test(String(role.permissions ?? "")) ? String(role.permissions) : "0",
      ...(role.channel_permissions === undefined && role.channelPermissions === undefined
        ? {}
        : {
            channelPermissions: /^\d{1,25}$/.test(String(role.channel_permissions ?? role.channelPermissions ?? ""))
              ? String(role.channel_permissions ?? role.channelPermissions)
              : "invalid",
          }),
    }))
    .sort((a, b) => b.position - a.position);
}

export function rolesForPicker(guild) {
  const roles = Array.isArray(guild?.roles) ? guild.roles : [];
  const botPosition = typeof guild?.botRolePosition === "number" ? guild.botRolePosition : undefined;
  return roles
    .filter((role) => role.id !== guild?.id)
    .map((role) => ({
      id: role.id,
      name: role.name,
      color: role.color,
      problem: roleProblem(role, { guildId: guild?.id, botPosition }),
    }));
}
