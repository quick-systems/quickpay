import { createPrivateKey, createSign } from "node:crypto";

export const APP_PERMISSIONS = Object.freeze({ contents: "write", pull_requests: "write", checks: "read", statuses: "read", metadata: "read" });
export const REQUIRED_CHECK = "validate";

const API = "https://api.github.com";
const APP_ID = /^\d{1,12}$/;
const INSTALLATION_ID = /^\d{1,15}$/;
const SHA = /^[0-9a-f]{40}$/;
const REPO = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/;
const BRANCH = /^[A-Za-z0-9._/-]{1,200}$/;
const FILE_PAGES = 3;

export class GithubWriteError extends Error {
  constructor(message, code, status = 0) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const PEM = /^-----BEGIN (RSA PRIVATE KEY|PRIVATE KEY)-----\n[A-Za-z0-9+/=\n]+\n-----END (RSA PRIVATE KEY|PRIVATE KEY)-----\n$/;

export const APP_CONFIG_MESSAGES = Object.freeze({
  app_id_missing: "THEME_GITHUB_APP_ID is not set",
  app_id_invalid: "THEME_GITHUB_APP_ID must be the numeric App ID",
  installation_missing: "THEME_GITHUB_APP_INSTALLATION_ID is not set",
  installation_invalid: "THEME_GITHUB_APP_INSTALLATION_ID must be the numeric installation ID",
  key_missing: "THEME_GITHUB_APP_PRIVATE_KEY is not set",
  key_not_base64: "THEME_GITHUB_APP_PRIVATE_KEY is not valid single line Base64",
  key_not_pem: "THEME_GITHUB_APP_PRIVATE_KEY does not decode to a PEM private key",
  key_invalid: "THEME_GITHUB_APP_PRIVATE_KEY decodes to a PEM file that is not a usable RSA private key",
});

export function decodePrivateKey(value) {
  const text = String(value ?? "").trim();
  if (!text) return { error: "key_missing" };
  if (!BASE64.test(text) || text.length % 4 === 1) return { error: "key_not_base64" };
  const padded = text.includes("=") ? text : text.padEnd(text.length + ((4 - (text.length % 4)) % 4), "=");
  if (padded.length % 4 !== 0) return { error: "key_not_base64" };
  const bytes = Buffer.from(padded, "base64");
  if (!bytes.length || bytes.toString("base64") !== padded) return { error: "key_not_base64" };
  let pem;
  try {
    pem = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return { error: "key_not_pem" };
  }
  pem = `${pem.replace(/\r\n/g, "\n").trim()}\n`;
  const match = PEM.exec(pem);
  if (!match || match[1] !== match[2]) return { error: "key_not_pem" };
  try {
    const key = createPrivateKey(pem);
    return key.asymmetricKeyType === "rsa" ? { key } : { error: "key_invalid" };
  } catch {
    return { error: "key_invalid" };
  }
}

export function githubAppConfigCheck(env = process.env) {
  const problems = [];
  const appId = String(env.THEME_GITHUB_APP_ID ?? "").trim();
  const installationId = String(env.THEME_GITHUB_APP_INSTALLATION_ID ?? "").trim();
  if (!appId) problems.push("app_id_missing");
  else if (!APP_ID.test(appId)) problems.push("app_id_invalid");
  if (!installationId) problems.push("installation_missing");
  else if (!INSTALLATION_ID.test(installationId)) problems.push("installation_invalid");
  const decoded = decodePrivateKey(env.THEME_GITHUB_APP_PRIVATE_KEY);
  if (decoded.error) problems.push(decoded.error);
  if (problems.length) return { ok: false, problems: problems.map((code) => ({ code, message: APP_CONFIG_MESSAGES[code] })) };
  return { ok: true, problems: [], config: { appId, installationId, key: decoded.key } };
}

export function githubAppConfig(env = process.env) {
  return githubAppConfigCheck(env).config ?? null;
}

export function appJwt({ appId, key }, nowMs = Date.now()) {
  const iat = Math.floor(nowMs / 1000) - 60;
  const encode = (value) => Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
  const unsigned = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({ iat, exp: iat + 540, iss: appId })}`;
  const signature = createSign("RSA-SHA256").update(unsigned).sign(key).toString("base64url");
  return `${unsigned}.${signature}`;
}

function repoPath(repo) {
  if (typeof repo !== "string" || !REPO.test(repo) || repo.includes("..")) throw new GithubWriteError("Invalid repository name", "invalid");
  const [owner, name] = repo.split("/");
  return { path: `${encodeURIComponent(owner)}/${encodeURIComponent(name)}`, name };
}

function pullNumber(number) {
  if (!Number.isInteger(number) || number < 1) throw new GithubWriteError("Invalid pull request number", "invalid");
  return number;
}

function shaOf(value) {
  if (!SHA.test(String(value))) throw new GithubWriteError("Invalid commit sha", "invalid");
  return value;
}

function githubMessage(data) {
  const text = typeof data?.message === "string" ? data.message : "";
  return text.replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, 200);
}

function failureFor(res, data) {
  const status = res.status;
  const detail = githubMessage(data);
  if (status === 429 || (status === 403 && res.headers.get("x-ratelimit-remaining") === "0")) {
    return new GithubWriteError("GitHub rate limit reached. Try again later.", "rate_limited", status);
  }
  if (status === 401) return new GithubWriteError("GitHub rejected the app credentials", "unauthorized", status);
  if (status === 403) return new GithubWriteError(`The GitHub App is not allowed to do this${detail ? `: ${detail}` : ""}`, "forbidden", status);
  if (status === 404) return new GithubWriteError("GitHub could not find the pull request or the repository for the app", "not_found", status);
  if (status === 405) return new GithubWriteError(`GitHub refused the merge${detail ? `: ${detail}` : ""}`, "not_mergeable", status);
  if (status === 409) return new GithubWriteError(`GitHub reported a conflict${detail ? `: ${detail}` : ""}`, "conflict", status);
  if (status === 422) return new GithubWriteError(`GitHub refused the request${detail ? `: ${detail}` : ""}`, "unprocessable", status);
  return new GithubWriteError(`GitHub returned ${status}`, "upstream", status);
}

export function githubWriter({ config, repo, fetchImpl, apiBase = API, timeoutMs = 15000, now = () => Date.now() }) {
  const doFetch = fetchImpl ?? ((...args) => fetch(...args));
  const target = repoPath(repo);
  let token = null;

  async function send(method, url, { auth, body } = {}) {
    const headers = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "quickshop-themes", Authorization: `Bearer ${auth}` };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    let res;
    try {
      res = await doFetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
    } catch {
      throw new GithubWriteError("GitHub could not be reached. Try again later.", "network");
    }
    let data = null;
    try {
      data = res.status === 204 ? null : await res.json();
    } catch {
      data = null;
    }
    if (!res.ok) throw failureFor(res, data);
    return data;
  }

  async function installationToken() {
    if (token) return token;
    if (!config) throw new GithubWriteError("The GitHub App for theme merges is not configured", "app_missing");
    let data;
    try {
      data = await send("POST", `${apiBase}/app/installations/${encodeURIComponent(config.installationId)}/access_tokens`, {
        auth: appJwt(config, now()),
        body: { repositories: [target.name], permissions: APP_PERMISSIONS },
      });
    } catch (error) {
      if (error.code === "network" || error.code === "rate_limited") throw error;
      throw new GithubWriteError(
        "The GitHub App could not get access to the themes repository. Check that it is installed on that repository with the required permissions.",
        "app_access",
        error.status
      );
    }
    const granted = data?.permissions ?? {};
    const missing = Object.entries(APP_PERMISSIONS).filter(([name, level]) => !(granted[name] === level || (level === "read" && granted[name] === "write")));
    if (typeof data?.token !== "string" || !data.token || missing.length) {
      throw new GithubWriteError(`The GitHub App is missing permissions: ${missing.map(([name, level]) => `${name}:${level}`).join(", ") || "token"}`, "app_permissions");
    }
    token = data.token;
    return token;
  }

  const api = async (method, path, body) => send(method, `${apiBase}/repos/${target.path}${path}`, { auth: await installationToken(), body });

  return {
    repo,
    async checkAccess() {
      await installationToken();
      const data = await api("GET", "");
      return { repository: typeof data?.full_name === "string" ? data.full_name : null };
    },
    async getPull(number) {
      return api("GET", `/pulls/${pullNumber(number)}`);
    },
    async listPullFiles(number) {
      const files = [];
      for (let page = 1; page <= FILE_PAGES; page++) {
        const batch = await api("GET", `/pulls/${pullNumber(number)}/files?per_page=100&page=${page}`);
        if (!Array.isArray(batch)) throw new GithubWriteError("GitHub returned an unreadable file list", "upstream");
        for (const file of batch) {
          for (const name of [file?.filename, file?.previous_filename]) if (typeof name === "string" && name) files.push(name.slice(0, 300));
        }
        if (batch.length < 100) return { files, complete: true };
      }
      return { files, complete: false };
    },
    async branchHead(branch) {
      if (!BRANCH.test(String(branch)) || String(branch).includes("..")) throw new GithubWriteError("Invalid branch name", "invalid");
      const data = await api("GET", `/branches/${encodeURIComponent(branch)}`);
      return shaOf(data?.commit?.sha);
    },
    async compare(base, head) {
      const data = await api("GET", `/compare/${shaOf(base)}...${shaOf(head)}`);
      return { behindBy: Number(data?.behind_by), aheadBy: Number(data?.ahead_by), status: typeof data?.status === "string" ? data.status : null };
    },
    async checkRuns(sha) {
      const data = await api("GET", `/commits/${shaOf(sha)}/check-runs?check_name=${encodeURIComponent(REQUIRED_CHECK)}&filter=latest&per_page=50`);
      return Array.isArray(data?.check_runs) ? data.check_runs : [];
    },
    async approve(number, sha, body) {
      return api("POST", `/pulls/${pullNumber(number)}/reviews`, { commit_id: shaOf(sha), event: "APPROVE", body: String(body).slice(0, 500) });
    },
    async merge(number, { sha, title }) {
      return api("PUT", `/pulls/${pullNumber(number)}/merge`, { sha: shaOf(sha), merge_method: "squash", commit_title: String(title).slice(0, 200) });
    },
  };
}
