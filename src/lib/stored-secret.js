// Relative imports only, so scripts/seal-stored-secrets.mjs can run this same code under plain Node.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

// Secrets quickpay keeps in its own columns and needs in plain text again later: a website's webhook signing secret
// (shown to the seller, used to sign every delivery) and the Discord webhook addresses sales and tips are posted to
// (anyone holding one can post into that channel).
//
// They are sealed with AES-256-GCM under STORED_SECRETS_KEY, a key of their own (32 random bytes, base64): never
// NEXTAUTH_SECRET, which quickshop shares and which also signs sessions. Each value is bound to its column and row
// (the GCM additional data), so a sealed value copied to another row or column does not open, and it names the key
// it was sealed with:
//
//   sec1:<key id>:<base64url of IV, tag and ciphertext>
//
// The key id is a hash of the key, never the key. To rotate, set the new key as STORED_SECRETS_KEY and the old one in
// STORED_SECRETS_KEY_PREVIOUS (comma separated for several), deploy, then run scripts/seal-stored-secrets.mjs, which
// seals every value under the current key; then drop the previous key.
//
// Without STORED_SECRETS_KEY, new values are stored as they are (as before sealing existed) and a warning is logged,
// so a deploy without the key keeps working. A value without the prefix is read as it is: a row written before
// sealing, until the script seals it. A sealed value whose key is missing, or that fails its check, is never returned:
// the reader gets null, and the reason is logged with the column and row only, never the value.
//
// Never use this for a column quickshop reads: quickshop has no way to open these values. (quickshop only checks
// tip_settings."announceWebhookUrl" IS NOT NULL, which sealing keeps.)
const PREFIX = "sec1:";
const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const TAG_BYTES = 16;

export const STORED_SECRETS = Object.freeze({
  websiteWebhookSecret: { table: "websites", column: "webhookSecret", key: "id" },
  guildWebhookUrl: { table: "guilds", column: "webhookUrl", key: "id" },
  websiteNotifyWebhookUrl: { table: "websites", column: "notifyWebhookUrl", key: "id" },
  tipAnnounceWebhookUrl: { table: "tip_settings", column: "announceWebhookUrl", key: "userId" },
  webhookEndpointSecret: { table: "webhook_endpoints", column: "secret", key: "id" },
});

export class StoredSecretError extends Error {
  constructor(message) {
    super(message);
    this.name = "StoredSecretError";
  }
}

function parseKey(text, name) {
  const value = String(text ?? "").trim();
  if (!value) return null;
  const key = Buffer.from(value.replace(/-/g, "+").replace(/_/g, "/"), "base64");
  if (key.length !== 32) throw new StoredSecretError(`${name} must be 32 bytes, base64 encoded`);
  return key;
}

export const keyId = (key) => createHash("sha256").update("quickpay stored secret key id\0").update(key).digest("hex").slice(0, 12);

/** The keys from the environment: the current one (or null) and every key that may open a value, by key id. */
export function keyRing(env = process.env) {
  const current = parseKey(env.STORED_SECRETS_KEY, "STORED_SECRETS_KEY");
  const keys = new Map();
  if (current) keys.set(keyId(current), current);
  for (const part of String(env.STORED_SECRETS_KEY_PREVIOUS ?? "").split(",")) {
    const previous = parseKey(part, "STORED_SECRETS_KEY_PREVIOUS");
    if (previous && !keys.has(keyId(previous))) keys.set(keyId(previous), previous);
  }
  return { currentId: current ? keyId(current) : null, keys };
}

/** Whether new values are sealed: STORED_SECRETS_KEY is set and valid. */
export function storedSecretsReady(env = process.env) {
  try {
    return keyRing(env).currentId !== null;
  } catch {
    return false;
  }
}

/** The additional data a value is sealed with: its table, column and row, so it cannot be moved to another row. */
export function secretContext(kind, rowId) {
  const spec = STORED_SECRETS[kind];
  if (!spec) throw new StoredSecretError(`Unknown stored secret: ${kind}`);
  if (typeof rowId !== "string" || !rowId) throw new StoredSecretError("A stored secret needs the id of its row");
  return `quickpay.${spec.table}.${spec.column}:${rowId}`;
}

export const isSealedSecret = (value) => typeof value === "string" && value.startsWith(PREFIX);

/** The id of the key a sealed value names, or null for a plain value. */
export function sealedKeyId(value) {
  if (!isSealedSecret(value)) return null;
  return value.slice(PREFIX.length).split(":")[0] || null;
}

let warnedUnsealed = false;

/**
 * What to store for a secret: null for no value, the sealed text when STORED_SECRETS_KEY is set, otherwise the value
 * as it is. Throws when the key is set but invalid, so a misconfigured key never quietly stores plain text.
 */
export function sealSecret(kind, rowId, plain, env = process.env) {
  if (plain === null || plain === undefined || plain === "") return null;
  if (typeof plain !== "string") throw new StoredSecretError("A stored secret must be text");
  if (isSealedSecret(plain)) throw new StoredSecretError("This secret is already sealed");
  const context = secretContext(kind, rowId);
  const { currentId, keys } = keyRing(env);
  if (!currentId) {
    if (!warnedUnsealed) {
      warnedUnsealed = true;
      console.warn("STORED_SECRETS_KEY is not set: webhook secrets and Discord webhook addresses are stored unsealed");
    }
    return plain;
  }
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, keys.get(currentId), iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(context, "utf8"));
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `${PREFIX}${currentId}:${Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url")}`;
}

/** Opens a sealed value; throws a StoredSecretError saying why it cannot be opened. */
export function openSealed(kind, rowId, stored, env = process.env) {
  const context = secretContext(kind, rowId);
  const [kid, data, ...rest] = String(stored).slice(PREFIX.length).split(":");
  if (!kid || !data || rest.length) throw new StoredSecretError("Not a sealed value");
  const key = keyRing(env).keys.get(kid);
  if (!key) throw new StoredSecretError(`The key ${kid} this value was sealed with is not available`);
  const bytes = Buffer.from(data, "base64url");
  if (bytes.length < IV_BYTES + TAG_BYTES) throw new StoredSecretError("Not a sealed value");
  const decipher = createDecipheriv(ALGORITHM, key, bytes.subarray(0, IV_BYTES), { authTagLength: TAG_BYTES });
  decipher.setAAD(Buffer.from(context, "utf8"));
  decipher.setAuthTag(bytes.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
  try {
    return Buffer.concat([decipher.update(bytes.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]).toString("utf8");
  } catch {
    throw new StoredSecretError("The value failed its integrity check");
  }
}

/**
 * The secret in plain text, or null when there is none or it cannot be opened (a missing or invalid key, a value
 * moved from another row, a damaged value). The reason is logged with the column and row only, never the value.
 */
export function openSecret(kind, rowId, stored, env = process.env) {
  if (stored === null || stored === undefined || stored === "") return null;
  if (!isSealedSecret(stored)) return String(stored);
  try {
    return openSealed(kind, rowId, stored, env);
  } catch (error) {
    let where = kind;
    try {
      where = secretContext(kind, rowId);
    } catch {
      // the kind or row id is itself the problem; the kind alone is logged
    }
    console.error(`stored secret ${where} could not be opened: ${error?.message || "unknown error"}`);
    return null;
  }
}

export const websiteWebhookSecret = (website) =>
  website?.id ? openSecret("websiteWebhookSecret", website.id, website.webhookSecret) : null;

export const webhookEndpointSecret = (endpoint) =>
  endpoint?.id ? openSecret("webhookEndpointSecret", endpoint.id, endpoint.secret) : null;
