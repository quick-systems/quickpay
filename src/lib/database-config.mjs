import { readFileSync } from "node:fs";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const SOCKET_HOST = "unix-socket.invalid";
const URL_SSL_PARAMS = [
  "ssl",
  "sslmode",
  "sslcert",
  "sslkey",
  "sslrootcert",
  "sslpassword",
  "sslnegotiation",
  "uselibpqcompat",
];

function parse(connectionString) {
  const encoded = / |%[^a-f0-9]|%[a-f0-9][^a-f0-9]/i.test(connectionString)
    ? encodeURI(connectionString).replace(/%25(\d\d)/g, "%$1")
    : connectionString;
  try {
    return new URL(encoded);
  } catch {
    try {
      const url = new URL(encoded.replace("@/", `@${SOCKET_HOST}/`));
      return url.hostname === SOCKET_HOST ? url : null;
    } catch {
      return null;
    }
  }
}

export function isLocalDatabase(url, env = process.env) {
  const override = url.searchParams.get("host") || (url.hostname === SOCKET_HOST ? env.PGHOST : null);
  if (override) return override.startsWith("/") || LOCAL_HOSTS.has(override.toLowerCase());
  if (url.protocol === "socket:" || url.hostname === SOCKET_HOST) return true;
  return LOCAL_HOSTS.has(url.hostname.toLowerCase());
}

function readCa(value, readFile) {
  const ca = String(value ?? "").trim();
  if (!ca) return undefined;
  if (ca.includes("-----BEGIN")) return ca.replace(/\\n/g, "\n");
  return readFile(ca, "utf8");
}

export function strictSsl(env = process.env, readFile = readFileSync) {
  const ssl = { rejectUnauthorized: true };
  const ca = readCa(env.DATABASE_SSL_CA, readFile);
  if (ca) ssl.ca = ca;
  return ssl;
}

export function databaseConfig(connectionString, env = process.env, readFile = readFileSync) {
  if (!connectionString) return { connectionString };
  if (env.DATABASE_SSL === "disable") return { connectionString };
  if (connectionString.startsWith("/")) return { connectionString };

  const url = parse(connectionString);
  if (!url) throw new Error("DATABASE_URL is not a valid connection URL");
  if (isLocalDatabase(url, env)) return { connectionString };

  for (const name of [...url.searchParams.keys()]) {
    if (URL_SSL_PARAMS.includes(name.toLowerCase())) url.searchParams.delete(name);
  }
  return { connectionString: url.toString().replace(`@${SOCKET_HOST}/`, "@/"), ssl: strictSsl(env, readFile) };
}
