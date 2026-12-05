import { open } from "@/lib/secret-box";

const GRANT_API = "https://api.github.com/applications";
const ROW_SELECT = { userId: true, tokenCiphertext: true, tokenIv: true, tokenTag: true, keyVersion: true, revokedAt: true };

const REVOKED = new Set([204, 404, 422]);
const RETRY_DELAYS_MS = [200, 800];

const transient = (status) => status === 429 || status >= 500;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const GITHUB_REVOKE_ENV = ["GITHUB_OAUTH_CLIENT_ID", "GITHUB_OAUTH_CLIENT_SECRET", "THEME_TOKEN_KEY", "THEME_TOKEN_KEY_PREVIOUS"];

export function revokeCredentials(env = process.env) {
  const clientId = String(env.GITHUB_OAUTH_CLIENT_ID ?? "").trim();
  const clientSecret = String(env.GITHUB_OAUTH_CLIENT_SECRET ?? "").trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

export function openGithubToken(row, env = process.env) {
  return open(
    { ciphertext: row.tokenCiphertext, iv: row.tokenIv, tag: row.tokenTag, keyVersion: row.keyVersion },
    `github-token:${row.userId}`,
    env,
  );
}

async function grantStatus(accessToken, { env = process.env, fetchImpl } = {}) {
  const credentials = revokeCredentials(env);
  if (!credentials || typeof accessToken !== "string" || !accessToken) return null;
  const send = fetchImpl ?? fetch;
  const res = await send(`${GRANT_API}/${encodeURIComponent(credentials.clientId)}/grant`, {
    method: "DELETE",
    headers: {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "quickshop-themes",
      "Content-Type": "application/json",
      Authorization: `Basic ${btoa(`${credentials.clientId}:${credentials.clientSecret}`)}`,
    },
    body: JSON.stringify({ access_token: accessToken }),
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  return res.status;
}

export async function revokeGithubToken(accessToken, options = {}) {
  return REVOKED.has(await grantStatus(accessToken, options));
}

export async function prepareGithubRevoke(prisma, userId, env = process.env) {
  try {
    const row = await prisma.githubConnection.findUnique({ where: { userId }, select: ROW_SELECT });
    if (!row) return { status: "none" };
    if (row.revokedAt) return { status: "already_revoked" };
    if (!revokeCredentials(env)) return { status: "failed" };
    return { status: "pending", token: openGithubToken(row, env) };
  } catch {
    console.error(`GitHub grant revoke could not be prepared for ${userId}`);
    return { status: "failed" };
  }
}

export async function finishGithubRevoke(pending, options = {}) {
  if (pending?.status !== "pending") return pending?.status ?? "none";
  const delays = options.retryDelays ?? RETRY_DELAYS_MS;
  let failure = "error";
  let attempts = 0;
  while (attempts <= delays.length) {
    if (attempts) await pause(delays[attempts - 1]);
    attempts += 1;
    try {
      const status = await grantStatus(pending.token, options);
      if (REVOKED.has(status)) return "revoked";
      failure = status === null ? "not configured" : `HTTP ${status}`;
      if (status === null || !transient(status)) break;
    } catch (error) {
      failure = error?.name ?? "error";
    }
  }
  console.warn(`GitHub grant revoke after deletion failed (${failure}) after ${attempts} attempt(s); the grant stays until it is removed on GitHub`);
  return "failed";
}
