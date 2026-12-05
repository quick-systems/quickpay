import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_FORMAT = /^(?:(\d{1,4}):)?([A-Za-z0-9+/_-]{43}=?)$/;
const B64 = /^[A-Za-z0-9+/]+={0,2}$/;

export class SecretBoxError extends Error {
  constructor(message) {
    super(message);
    this.name = "SecretBoxError";
  }
}

function parseKey(value) {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const match = KEY_FORMAT.exec(text);
  if (!match) return null;
  const key = Buffer.from(match[2].replace(/-/g, "+").replace(/_/g, "/"), "base64");
  if (key.length !== 32) return null;
  const version = match[1] ? Number(match[1]) : 1;
  if (!Number.isInteger(version) || version < 1) return null;
  return { version, key };
}

export function secretKeys(env = process.env) {
  const current = parseKey(env.THEME_TOKEN_KEY);
  if (!current) return null;
  const keys = new Map([[current.version, current.key]]);
  const previous = parseKey(env.THEME_TOKEN_KEY_PREVIOUS);
  if (previous && !keys.has(previous.version)) keys.set(previous.version, previous.key);
  return { current: current.version, keys };
}

export function secretBoxReady(env = process.env) {
  return Boolean(secretKeys(env));
}

export function seal(plaintext, context, env = process.env) {
  const ring = secretKeys(env);
  if (!ring) throw new SecretBoxError("THEME_TOKEN_KEY is missing or invalid");
  if (typeof plaintext !== "string" || !plaintext) throw new SecretBoxError("Nothing to encrypt");
  if (typeof context !== "string" || !context) throw new SecretBoxError("An encryption context is required");
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, ring.keys.get(ring.current), iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(context, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return {
    ciphertext: ciphertext.toString("base64"),
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    keyVersion: ring.current,
  };
}

function decode(value, length) {
  if (typeof value !== "string" || !B64.test(value)) return null;
  const bytes = Buffer.from(value, "base64");
  if (length !== undefined && bytes.length !== length) return null;
  return bytes;
}

export function open(box, context, env = process.env) {
  const ring = secretKeys(env);
  if (!ring) throw new SecretBoxError("THEME_TOKEN_KEY is missing or invalid");
  const key = ring.keys.get(Number(box?.keyVersion));
  if (!key) throw new SecretBoxError("The key for this secret is not available");
  const iv = decode(box?.iv, IV_BYTES);
  const tag = decode(box?.tag, TAG_BYTES);
  const ciphertext = decode(box?.ciphertext);
  if (!iv || !tag || !ciphertext || !ciphertext.length) throw new SecretBoxError("The stored secret is malformed");
  try {
    const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
    decipher.setAAD(Buffer.from(String(context), "utf8"));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  } catch {
    throw new SecretBoxError("The stored secret could not be decrypted");
  }
}

export function needsRotation(box, env = process.env) {
  const ring = secretKeys(env);
  return Boolean(ring) && Number(box?.keyVersion) !== ring.current;
}
