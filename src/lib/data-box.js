import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";

// Seals data quickpay keeps at rest for a while (webhook bodies waiting for a retry, generated
// export files) with AES-256-GCM. The key is DATA_ENCRYPTION_KEY when set (32 bytes, base64), or
// otherwise derived from NEXTAUTH_SECRET with HKDF under its own label, so no new secret is needed
// to deploy. Each sealed value names its key, so a later DATA_ENCRYPTION_KEY can be added without
// breaking what was sealed before, as long as NEXTAUTH_SECRET stays the same.
const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const TAG_BYTES = 16;
const VERSION = 1;
const KEY_IDS = { explicit: 1, derived: 2 };

export class DataBoxError extends Error {
  constructor(message) {
    super(message);
    this.name = "DataBoxError";
  }
}

function explicitKey(env) {
  const text = String(env.DATA_ENCRYPTION_KEY ?? "").trim();
  if (!text) return null;
  const key = Buffer.from(text.replace(/-/g, "+").replace(/_/g, "/"), "base64");
  return key.length === 32 ? key : null;
}

function derivedKey(env) {
  const secret = String(env.NEXTAUTH_SECRET ?? "");
  if (!secret) return null;
  return Buffer.from(hkdfSync("sha256", secret, "quickpay", "quickpay data at rest v1", 32));
}

function keyRing(env = process.env) {
  const keys = new Map();
  const explicit = explicitKey(env);
  const derived = derivedKey(env);
  if (explicit) keys.set(KEY_IDS.explicit, explicit);
  if (derived) keys.set(KEY_IDS.derived, derived);
  const current = explicit ? KEY_IDS.explicit : derived ? KEY_IDS.derived : null;
  return { current, keys };
}

export const dataBoxReady = (env = process.env) => keyRing(env).current !== null;

function aad(context) {
  if (typeof context !== "string" || !context) throw new DataBoxError("An encryption context is required");
  return createHash("sha256").update(context, "utf8").digest();
}

// Returns bytes: version, key id, IV, tag, then the ciphertext.
export function sealBytes(plain, context, env = process.env) {
  const { current, keys } = keyRing(env);
  if (current === null) throw new DataBoxError("No key: set NEXTAUTH_SECRET or DATA_ENCRYPTION_KEY");
  const data = Buffer.isBuffer(plain) ? plain : Buffer.from(String(plain), "utf8");
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, keys.get(current), iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(aad(context));
  const body = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([Buffer.from([VERSION, current]), iv, cipher.getAuthTag(), body]);
}

export function openBytes(sealed, context, env = process.env) {
  const bytes = Buffer.isBuffer(sealed) ? sealed : Buffer.from(sealed ?? []);
  if (bytes.length < 2 + IV_BYTES + TAG_BYTES || bytes[0] !== VERSION) throw new DataBoxError("Not a sealed value");
  const key = keyRing(env).keys.get(bytes[1]);
  if (!key) throw new DataBoxError("The key this value was sealed with is not available");
  const iv = bytes.subarray(2, 2 + IV_BYTES);
  const tag = bytes.subarray(2 + IV_BYTES, 2 + IV_BYTES + TAG_BYTES);
  const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
  decipher.setAAD(aad(context));
  decipher.setAuthTag(tag);
  try {
    return Buffer.concat([decipher.update(bytes.subarray(2 + IV_BYTES + TAG_BYTES)), decipher.final()]);
  } catch {
    throw new DataBoxError("The value could not be opened");
  }
}

// Text columns hold the sealed bytes as base64 with a prefix, so a plain value is never mistaken for one.
const TEXT_PREFIX = "box1:";
export const sealText = (plain, context, env) => TEXT_PREFIX + sealBytes(plain, context, env).toString("base64");

export function openText(value, context, env) {
  const text = String(value ?? "");
  if (!text.startsWith(TEXT_PREFIX)) throw new DataBoxError("Not a sealed value");
  return openBytes(Buffer.from(text.slice(TEXT_PREFIX.length), "base64"), context, env).toString("utf8");
}
