import { createHash } from "node:crypto";

import { writeAudit } from "@/lib/theme-admin";
import { checkCustomCss } from "@/lib/theme-css";
import { publicPreviews } from "@/lib/theme-previews";
import { formatThemeErrors, storedThemeData, themeFromData, validateTheme } from "@/lib/theme-schema";

export const DEFAULT_THEMES_REPO = "quick-systems/quickshop-themes";
export const THEME_STATUSES = ["published", "hidden", "withdrawn", "retired"];
export const THEME_VISIBILITIES = ["public", "unlisted", "hidden"];

export const SUBMISSION_TRANSITIONS = {
  start_review: { from: ["submitted"], to: "in_review", event: "review_started" },
  approve: { from: ["in_review"], to: "approved", event: "approved" },
  reject: { from: ["submitted", "in_review", "approved"], to: "rejected", event: "rejected" },
  publish: { from: ["approved"], to: "published", event: "published" },
};
export const SUBMISSION_TASKS = ["refresh"];

export const THEME_TRANSITIONS = {
  hide: { from: ["published"], to: "hidden", event: "theme_hidden" },
  withdraw: { from: ["published", "hidden"], to: "withdrawn", event: "theme_withdrawn" },
  restore: { from: ["hidden", "withdrawn"], to: "published", event: "theme_restored" },
};
export const THEME_EDITS = {
  edit_metadata: "theme_metadata_updated",
  set_premium: "theme_premium_set",
  set_visibility: "theme_visibility_set",
};

export const REVIEW_LIMITS = { reasonMin: 3, reasonMax: 1000, name: 100, description: 500, tags: 8, bodyBytes: 16 * 1024, fileBytes: 256 * 1024 };

const LOCKED_DRAFT = ["submitted", "in_review", "approved"];
const DRAFT_STATUS = { in_review: "in_review", approved: "approved", rejected: "rejected", published: "draft" };
const OPEN_STATUSES = ["submitted", "in_review"];

const REPO = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/;
const SHA = /^[0-9a-f]{40}$/;
const THEME_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const SUBMISSION_ID = /^[a-z0-9]{8,40}$/;
const TAG = /^[a-z0-9][a-z0-9-]{0,23}$/;
const HASH = /^[0-9a-f]{64}$/;
const UNSAFE_TEXT = /[<>\u0000-\u001f\u007f]/;
const THEME_FILE = /^themes\/[a-z0-9][a-z0-9_-]{0,63}\/(theme\.json|style\.css)$/;
const PR_URL = /^https:\/\/github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9._-]+\/pull\/\d{1,10}$/;
const PR_FILE_PAGES = 3;

export const ADMIN_THEME_SELECT = {
  id: true,
  name: true,
  author: true,
  image: true,
  data: true,
  proOnly: true,
  source: true,
  syncedAt: true,
  status: true,
  visibility: true,
  version: true,
  submissionId: true,
  publishedAt: true,
  publishedBy: true,
  publishMode: true,
  premiumManaged: true,
  createdAt: true,
  updatedAt: true,
};

export const ADMIN_SUBMISSION_SELECT = {
  id: true,
  draftId: true,
  ownerId: true,
  slug: true,
  version: true,
  status: true,
  validation: true,
  snapshot: true,
  prNumber: true,
  prUrl: true,
  prState: true,
  prMergedAt: true,
  headSha: true,
  branch: true,
  forkFullName: true,
  lastSyncAt: true,
  lastError: true,
  reviewedBy: true,
  reviewedAt: true,
  reviewNote: true,
  mergeCommitSha: true,
  contentCheck: true,
  publishMode: true,
  publishedAt: true,
  publishedBy: true,
  createdAt: true,
  updatedAt: true,
  owner: { select: { id: true, name: true, discordUsername: true } },
};

const EVENT_SELECT = { id: true, submissionId: true, themeId: true, actorId: true, actorKind: true, action: true, detail: true, createdAt: true };

const isPlain = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

const clone = (value) => JSON.parse(JSON.stringify(value));

class ReviewConflict extends Error {}

function failure(status, message, extra = {}) {
  return { ok: false, status, message, ...extra };
}

export function validThemeId(id) {
  return typeof id === "string" && THEME_ID.test(id);
}

export function validReviewSubmissionId(id) {
  return typeof id === "string" && SUBMISSION_ID.test(id);
}

export function themesRepo(env = process.env) {
  const value = String(env.THEME_SUBMISSIONS_REPO ?? "").trim() || DEFAULT_THEMES_REPO;
  return REPO.test(value) && !value.includes("..") ? value : null;
}

export function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (isPlain(value)) {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

export function hashTheme(theme) {
  return createHash("sha256").update(stableStringify(clone(theme))).digest("hex");
}

function issueText(issue) {
  if (typeof issue === "string") return issue;
  const where = Number.isInteger(issue?.line) ? ` (line ${issue.line}${Number.isInteger(issue?.column) ? `, column ${issue.column}` : ""})` : "";
  return `${String(issue?.message ?? "invalid CSS")}${where}`;
}

export function canonicalTheme(input) {
  const result = validateTheme(input);
  if (!result.ok) return { ok: false, errors: formatThemeErrors(result.errors).slice(0, 20), cssErrors: [] };
  const css = checkCustomCss(result.theme.customCss ?? "");
  if (!css.ok) return { ok: false, errors: [], cssErrors: (css.issues ?? []).map(issueText).slice(0, 20) };
  const theme = clone(result.theme);
  if (css.css) theme.customCss = css.css;
  else delete theme.customCss;
  return { ok: true, theme, hash: hashTheme(theme) };
}

function flatten(value, prefix = "", out = new Map()) {
  if (isPlain(value)) {
    for (const [key, item] of Object.entries(value)) flatten(item, prefix ? `${prefix}.${key}` : key, out);
  } else if (prefix) {
    out.set(prefix, Array.isArray(value) ? JSON.stringify(value) : value);
  }
  return out;
}

function shortValue(value) {
  if (value === undefined || value === null) return null;
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.length > 200 ? `${text.slice(0, 197)}...` : text;
}

function cssLines(css) {
  return String(css ?? "")
    .replace(/}/g, "}\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function cssChanges(before, after) {
  const a = String(before ?? "");
  const b = String(after ?? "");
  if (a === b) return null;
  const left = cssLines(a);
  const right = cssLines(b);
  const leftSet = new Set(left);
  const rightSet = new Set(right);
  return {
    removed: left.filter((line) => !rightSet.has(line)).slice(0, 50).map(shortValue),
    added: right.filter((line) => !leftSet.has(line)).slice(0, 50).map(shortValue),
    beforeBytes: new TextEncoder().encode(a).length,
    afterBytes: new TextEncoder().encode(b).length,
  };
}

export function compareThemes(before, after, { limit = 200 } = {}) {
  const left = flatten(isPlain(before) ? { ...before, customCss: undefined } : {});
  const right = flatten(isPlain(after) ? { ...after, customCss: undefined } : {});
  const keys = [...new Set([...left.keys(), ...right.keys()])].sort();
  const changes = [];
  for (const key of keys) {
    const a = left.get(key);
    const b = right.get(key);
    if (a === b || (a === undefined && b === undefined)) continue;
    changes.push({ path: key, before: shortValue(a), after: shortValue(b) });
  }
  return {
    changes: changes.slice(0, limit),
    truncated: changes.length > limit,
    css: cssChanges(isPlain(before) ? before.customCss : "", isPlain(after) ? after.customCss : ""),
  };
}

function readerError(message, code, status = 0) {
  return Object.assign(new Error(message), { code, status });
}

function repoPath(repo) {
  if (typeof repo !== "string" || !REPO.test(repo) || repo.includes("..")) throw readerError("Invalid repository name", "invalid");
  const [owner, name] = repo.split("/");
  return `${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
}

export function githubReader({ token = null, fetchImpl, apiBase = "https://api.github.com", rawBase = "https://raw.githubusercontent.com", timeoutMs = 15000 } = {}) {
  const doFetch = fetchImpl ?? ((...args) => fetch(...args));

  async function get(url, headers) {
    try {
      return await doFetch(url, { method: "GET", headers, redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
    } catch {
      throw readerError("GitHub could not be reached. Try again later.", "network");
    }
  }

  async function getJson(url) {
    const headers = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "quickshop-themes" };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await get(url, headers);
    if (res.status === 404) throw readerError("The pull request was not found on GitHub", "not_found", 404);
    if (res.status === 429 || (res.status === 403 && res.headers.get("x-ratelimit-remaining") === "0")) {
      throw readerError("GitHub rate limit reached. Try again later.", "rate_limited", res.status);
    }
    if (res.status === 401 || res.status === 403) throw readerError("GitHub refused the request", "forbidden", res.status);
    if (!res.ok) throw readerError(`GitHub returned ${res.status}`, "upstream", res.status);
    try {
      return await res.json();
    } catch {
      throw readerError("GitHub returned an unreadable response", "upstream", res.status);
    }
  }

  return {
    async getPull(repo, number) {
      const path = repoPath(repo);
      if (!Number.isInteger(number) || number < 1) throw readerError("Invalid pull request number", "invalid");
      return getJson(`${apiBase}/repos/${path}/pulls/${number}`);
    },

    async listPullFiles(repo, number) {
      const path = repoPath(repo);
      if (!Number.isInteger(number) || number < 1) throw readerError("Invalid pull request number", "invalid");
      const files = [];
      for (let page = 1; page <= PR_FILE_PAGES; page++) {
        const batch = await getJson(`${apiBase}/repos/${path}/pulls/${number}/files?per_page=100&page=${page}`);
        if (!Array.isArray(batch)) throw readerError("GitHub returned an unreadable file list", "upstream");
        for (const file of batch) {
          for (const name of [file?.filename, file?.previous_filename]) if (typeof name === "string" && name) files.push(name.slice(0, 300));
        }
        if (batch.length < 100) return { files, complete: true };
      }
      return { files, complete: false };
    },

    async readFile(repo, commit, file) {
      const path = repoPath(repo);
      if (!SHA.test(String(commit))) throw readerError("Invalid commit sha", "invalid");
      if (!THEME_FILE.test(String(file))) throw readerError("Invalid theme file path", "invalid");
      const res = await get(`${rawBase}/${path}/${commit}/${file}`, { "User-Agent": "quickshop-themes" });
      if (res.status === 404) return null;
      if (res.status !== 200) throw readerError(`GitHub returned ${res.status} for ${file}`, "upstream", res.status);
      const declared = Number(res.headers.get("content-length"));
      if (Number.isFinite(declared) && declared > REVIEW_LIMITS.fileBytes) throw readerError(`${file} is too large`, "too_large");
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.byteLength > REVIEW_LIMITS.fileBytes) throw readerError(`${file} is too large`, "too_large");
      try {
        return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      } catch {
        throw readerError(`${file} is not UTF-8 text`, "invalid");
      }
    },
  };
}

export function pullSummary(pull) {
  const merged = pull?.merged === true || Boolean(pull?.merged_at);
  const prState = merged ? "merged" : pull?.state === "closed" ? "closed" : "open";
  const mergedDate = merged && pull?.merged_at ? new Date(pull.merged_at) : null;
  return {
    prState,
    prMergedAt: mergedDate && !Number.isNaN(mergedDate.getTime()) ? mergedDate : null,
    headSha: SHA.test(String(pull?.head?.sha)) ? pull.head.sha : null,
    mergeCommitSha: merged && SHA.test(String(pull?.merge_commit_sha)) ? pull.merge_commit_sha : null,
  };
}

export async function readMergedTheme({ reader, repo, commit, slug }) {
  const base = `themes/${slug}`;
  const [json, css] = await Promise.all([reader.readFile(repo, commit, `${base}/theme.json`), reader.readFile(repo, commit, `${base}/style.css`)]);
  if (json === null) return { status: "missing", errors: [`${base}/theme.json is not in commit ${commit.slice(0, 12)}`] };
  let meta = null;
  try {
    meta = JSON.parse(json);
  } catch {
    meta = null;
  }
  if (!isPlain(meta)) return { status: "invalid", errors: [`${base}/theme.json is not a JSON object`] };
  if (meta.schemaVersion !== 2) return { status: "invalid", errors: [`${base}/theme.json is not a version 2 theme`] };
  if (css !== null && meta.customCss !== undefined) return { status: "invalid", errors: ["customCss is set in theme.json and style.css; keep only one"] };
  const canonical = canonicalTheme(css === null ? meta : { ...meta, customCss: css });
  if (!canonical.ok) return { status: "invalid", errors: [...canonical.errors, ...canonical.cssErrors].slice(0, 20) };
  return { status: "ok", theme: canonical.theme, hash: canonical.hash };
}

export function pullFilesCheck(listing, slug, now = new Date()) {
  const prefix = `themes/${slug}/`;
  const files = Array.isArray(listing?.files) ? listing.files.map(String) : [];
  const outside = [...new Set(files.filter((name) => !name.startsWith(prefix) || name.includes("..")))].slice(0, 20);
  if (listing?.complete === false) outside.push("more than 300 changed files");
  return { checkedAt: now.toISOString(), outside };
}

export async function checkPullFiles({ reader, repo, row, now = new Date() }) {
  try {
    return pullFilesCheck(await reader.listPullFiles(repo, row.prNumber), row.slug, now);
  } catch (error) {
    return { checkedAt: now.toISOString(), outside: [], error: String(error?.code ?? "error").slice(0, 40) };
  }
}

export async function checkMergedContent({ submission, reader, repo, now = new Date() }) {
  const approved = canonicalTheme(submission.snapshot);
  const commit = SHA.test(String(submission.mergeCommitSha)) ? submission.mergeCommitSha : null;
  const base = { checkedAt: now.toISOString(), commit, snapshotHash: approved.ok ? approved.hash : null };
  if (!approved.ok) {
    return { ...base, status: "invalid", errors: ["The approved snapshot no longer passes validation", ...approved.errors, ...approved.cssErrors].slice(0, 20) };
  }
  if (submission.prState !== "merged" || !commit) return { ...base, status: "not_merged", errors: ["The pull request is not merged yet"] };
  let merged;
  try {
    merged = await readMergedTheme({ reader, repo, commit, slug: submission.slug });
  } catch (error) {
    return { ...base, status: "error", errors: [String(error?.message ?? "The merged files could not be read").slice(0, 200)] };
  }
  if (merged.status !== "ok") return { ...base, status: merged.status, errors: merged.errors };
  if (merged.hash === approved.hash) return { ...base, status: "match", mergedHash: merged.hash, errors: [] };
  const diff = compareThemes(approved.theme, merged.theme, { limit: 20 });
  return {
    ...base,
    status: "mismatch",
    mergedHash: merged.hash,
    errors: ["The merged files differ from the approved snapshot"],
    mismatches: [...diff.changes.map((change) => change.path), ...(diff.css ? ["customCss"] : [])],
  };
}

export function themeStatus(row) {
  if (row?.status === "retired" || (isPlain(row?.data) && row.data.retired === true)) return "retired";
  return THEME_STATUSES.includes(row?.status) ? row.status : "published";
}

export function publishReadiness(submission, { slugOwnerId = null, existing = null, input = {} } = {}) {
  const problems = [];
  const canonical = canonicalTheme(submission.snapshot);
  if (submission.status !== "approved") problems.push({ code: "not_approved", message: "Approve the submission before publishing it" });
  if (!canonical.ok) {
    problems.push({ code: "invalid", message: "The approved snapshot no longer passes validation", errors: [...canonical.errors, ...canonical.cssErrors] });
  }
  if (!slugOwnerId || slugOwnerId !== submission.ownerId) problems.push({ code: "slug", message: "The slug is no longer owned by the submitter" });
  if (existing && existing.source !== "submission") problems.push({ code: "collision", message: "A platform theme already uses this slug" });
  const files = isPlain(submission.validation) && isPlain(submission.validation.prFiles) ? submission.validation.prFiles : null;
  if (files && Array.isArray(files.outside) && files.outside.length) {
    problems.push({ code: "outside_files", message: `The pull request changes files outside themes/${submission.slug}/`, mismatches: files.outside.map(String).slice(0, 20) });
  } else if (files?.error) {
    problems.push({ code: "files_unchecked", message: "The changed files of the pull request could not be checked. Refresh from GitHub." });
  }
  const check = isPlain(submission.contentCheck) ? submission.contentCheck : null;
  const merged = submission.prState === "merged";
  const verified =
    merged &&
    canonical.ok &&
    check?.status === "match" &&
    check.snapshotHash === canonical.hash &&
    SHA.test(String(submission.mergeCommitSha)) &&
    check.commit === submission.mergeCommitSha;
  let mode = null;
  if (input.confirmManual === true) {
    if (!canonical.ok || input.snapshotHash !== canonical.hash) {
      problems.push({ code: "manual_hash", message: "The confirmed snapshot is not the approved snapshot" });
    } else {
      mode = "manual";
    }
  } else if (verified) {
    mode = "merged";
  } else if (!merged) {
    problems.push({ code: "not_merged", message: "The pull request is not merged. Merge it on GitHub, or confirm a manual publish of the approved snapshot" });
  } else if (check?.status === "mismatch") {
    problems.push({ code: "content_mismatch", message: "The merged files differ from the approved snapshot", mismatches: check.mismatches ?? [] });
  } else {
    problems.push({ code: "not_verified", message: "Refresh from GitHub to check the merged files before publishing" });
  }
  return {
    ok: problems.length === 0,
    mode,
    problems,
    hash: canonical.ok ? canonical.hash : null,
    theme: canonical.ok ? canonical.theme : null,
    manualAvailable: submission.status === "approved" && canonical.ok && !problems.some((problem) => problem.code === "outside_files" || problem.code === "files_unchecked"),
  };
}

function cleanText(value) {
  return typeof value === "string"
    ? value
        .replace(/\r\n?/g, "\n")
        .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "")
        .trim()
    : "";
}

export function parseSubmissionInput(body) {
  if (!isPlain(body)) return { error: "Request body must be a JSON object" };
  const action = body.action;
  if (!Object.hasOwn(SUBMISSION_TRANSITIONS, action) && !SUBMISSION_TASKS.includes(action)) return { error: "Unknown action" };
  const input = { action };
  if (action === "reject") {
    const reason = cleanText(body.reason);
    if (reason.length < REVIEW_LIMITS.reasonMin || reason.length > REVIEW_LIMITS.reasonMax) {
      return { error: `A rejection reason of ${REVIEW_LIMITS.reasonMin} to ${REVIEW_LIMITS.reasonMax} characters is required` };
    }
    input.reason = reason;
  }
  if (action === "publish") {
    if (body.confirmManual !== undefined && typeof body.confirmManual !== "boolean") return { error: "confirmManual must be true or false" };
    input.confirmManual = body.confirmManual === true;
    if (input.confirmManual) {
      if (typeof body.snapshotHash !== "string" || !HASH.test(body.snapshotHash)) return { error: "Confirm the exact snapshot hash for a manual publish" };
      input.snapshotHash = body.snapshotHash;
    }
  }
  return { input };
}

function cleanName(value) {
  if (typeof value !== "string") return { error: "name must be a string" };
  const name = value.trim();
  if (!name || name.length > REVIEW_LIMITS.name) return { error: `name must be 1 to ${REVIEW_LIMITS.name} characters` };
  if (UNSAFE_TEXT.test(name)) return { error: "name contains characters that are not allowed" };
  return { value: name };
}

function cleanDescription(value) {
  if (value === null) return { value: "" };
  if (typeof value !== "string") return { error: "description must be a string" };
  const description = value.trim();
  if (description.length > REVIEW_LIMITS.description) return { error: `description must be at most ${REVIEW_LIMITS.description} characters` };
  if (UNSAFE_TEXT.test(description)) return { error: "description contains characters that are not allowed" };
  return { value: description };
}

function cleanTags(value) {
  if (!Array.isArray(value)) return { error: "tags must be a list" };
  if (value.length > REVIEW_LIMITS.tags) return { error: `at most ${REVIEW_LIMITS.tags} tags` };
  const tags = [];
  for (const item of value) {
    const tag = typeof item === "string" ? item.trim().toLowerCase() : "";
    if (!TAG.test(tag)) return { error: "tags must be lowercase letters, digits and dashes, up to 24 characters" };
    if (!tags.includes(tag)) tags.push(tag);
  }
  return { value: tags };
}

export function parseThemeInput(body) {
  if (!isPlain(body)) return { error: "Request body must be a JSON object" };
  const action = body.action;
  if (!Object.hasOwn(THEME_TRANSITIONS, action) && !Object.hasOwn(THEME_EDITS, action)) return { error: "Unknown action" };
  const input = { action };
  if (Object.hasOwn(THEME_TRANSITIONS, action) && body.reason !== undefined) {
    const reason = cleanText(body.reason);
    if (reason.length > REVIEW_LIMITS.reasonMax) return { error: `reason must be at most ${REVIEW_LIMITS.reasonMax} characters` };
    if (reason) input.reason = reason;
  }
  if (action === "edit_metadata") {
    const meta = {};
    for (const [key, clean] of [
      ["name", cleanName],
      ["description", cleanDescription],
      ["tags", cleanTags],
    ]) {
      if (body[key] === undefined) continue;
      const result = clean(body[key]);
      if (result.error) return { error: result.error };
      meta[key] = result.value;
    }
    if (!Object.keys(meta).length) return { error: "Nothing to change" };
    input.meta = meta;
  }
  if (action === "set_premium") {
    if (typeof body.proOnly !== "boolean") return { error: "proOnly must be true or false" };
    input.proOnly = body.proOnly;
  }
  if (action === "set_visibility") {
    if (!THEME_VISIBILITIES.includes(body.visibility)) return { error: "visibility must be public, unlisted or hidden" };
    input.visibility = body.visibility;
  }
  return { input };
}

function audit(db, admin, app, { action, targetType, targetId = null, detail = {} }) {
  return writeAudit(db, { actorId: admin.id, app, action, targetType, targetId, detail: { ...detail, adminSource: admin.source ?? null } });
}

export function selfReviewBlocked(env = process.env) {
  return /^(1|true|yes|on)$/i.test(String(env.THEME_REVIEW_NO_SELF_APPROVAL ?? "").trim());
}

function adminEvent({ submissionId = null, draftId = null, themeId = null, admin, action, detail = {} }) {
  return { submissionId, draftId, themeId, actorId: admin.id, actorKind: "admin", action, detail };
}

function prUrlOf(row) {
  return typeof row.prUrl === "string" && PR_URL.test(row.prUrl) ? row.prUrl : null;
}

function publicCheck(check) {
  if (!isPlain(check)) return null;
  return {
    status: typeof check.status === "string" ? check.status : "unknown",
    commit: typeof check.commit === "string" ? check.commit : null,
    checkedAt: check.checkedAt ?? null,
    snapshotHash: typeof check.snapshotHash === "string" ? check.snapshotHash : null,
    errors: Array.isArray(check.errors) ? check.errors.map(String).slice(0, 20) : [],
    mismatches: Array.isArray(check.mismatches) ? check.mismatches.map(String).slice(0, 40) : [],
  };
}

function publicNearest(value) {
  if (!isPlain(value) || typeof value.themeId !== "string") return null;
  const share = (n) => (Number.isFinite(Number(n)) ? Math.max(0, Math.min(1, Number(n))) : 0);
  return { themeId: value.themeId.slice(0, 64), name: String(value.name ?? value.themeId).slice(0, 100), tokens: share(value.tokens), css: share(value.css), score: share(value.score) };
}

export function adminSubmission(row) {
  const validation = isPlain(row.validation) ? row.validation : {};
  const snapshot = isPlain(row.snapshot) ? row.snapshot : {};
  return {
    id: row.id,
    slug: row.slug,
    name: typeof snapshot.meta?.name === "string" ? snapshot.meta.name : row.slug,
    version: row.version,
    status: row.status,
    author: row.owner ? { id: row.owner.id, name: row.owner.name ?? null, discordUsername: row.owner.discordUsername ?? null } : { id: row.ownerId, name: null, discordUsername: null },
    githubLogin: typeof snapshot.meta?.author === "string" ? snapshot.meta.author : null,
    repo: row.forkFullName ?? null,
    branch: row.branch ?? null,
    prNumber: row.prNumber ?? null,
    prUrl: prUrlOf(row),
    prState: row.prState ?? null,
    prMergedAt: row.prMergedAt ?? null,
    mergeCommitSha: row.mergeCommitSha ?? null,
    validation: {
      ok: validation.ok === true,
      checkedAt: validation.checkedAt ?? null,
      warnings: Array.isArray(validation.warnings) ? validation.warnings.map((warning) => String(warning?.message ?? "")).filter(Boolean) : [],
      nearestPremium: publicNearest(validation.nearestPremium),
      outsideFiles: isPlain(validation.prFiles) && Array.isArray(validation.prFiles.outside) ? validation.prFiles.outside.map(String).slice(0, 20) : [],
    },
    headChanged: validation.headChanged === true,
    lastSyncAt: row.lastSyncAt ?? null,
    lastError: row.lastError ?? null,
    reviewNote: row.reviewNote ?? null,
    reviewedAt: row.reviewedAt ?? null,
    contentCheck: publicCheck(row.contentCheck),
    publishMode: row.publishMode ?? null,
    publishedAt: row.publishedAt ?? null,
    createdAt: row.createdAt,
  };
}

export function adminTheme(row, shops = 0) {
  const data = isPlain(row.data) ? row.data : {};
  return {
    id: row.id,
    name: row.name,
    author: row.author ?? (typeof data.author === "string" ? data.author : null),
    version: row.version ?? (typeof data.version === "string" ? data.version : null),
    description: typeof data.description === "string" ? data.description : "",
    tags: Array.isArray(data.tags) ? data.tags.filter((tag) => typeof tag === "string").slice(0, 8) : [],
    image: typeof row.image === "string" && row.image.startsWith("https://raw.githubusercontent.com/") ? row.image : null,
    previews: publicPreviews(data.previews),
    addedAt: row.createdAt ?? row.syncedAt ?? null,
    status: themeStatus(row),
    visibility: THEME_VISIBILITIES.includes(row.visibility) ? row.visibility : "public",
    proOnly: Boolean(row.proOnly),
    premiumManaged: Boolean(row.premiumManaged),
    source: row.source ?? null,
    submissionId: row.submissionId ?? null,
    publishMode: row.publishMode ?? null,
    publishedAt: row.publishedAt ?? null,
    shops,
  };
}

async function actorNames(prisma, events) {
  const ids = [...new Set(events.map((event) => event.actorId).filter(Boolean))];
  if (!ids.length) return new Map();
  const users = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, discordUsername: true } });
  return new Map(users.map((user) => [user.id, user.discordUsername || user.name || user.id]));
}

async function publicEvents(prisma, events) {
  const names = await actorNames(prisma, events);
  return events.map((event) => ({
    id: event.id,
    action: event.action,
    actorKind: event.actorKind,
    actor: event.actorId ? names.get(event.actorId) ?? event.actorId : null,
    detail: isPlain(event.detail) ? event.detail : {},
    createdAt: event.createdAt,
  }));
}

export async function adminOverview(prisma) {
  const [themes, usage, submissions] = await Promise.all([
    prisma.theme.findMany({ orderBy: { name: "asc" }, take: 500, select: ADMIN_THEME_SELECT }),
    prisma.shop.groupBy({ by: ["theme"], where: { theme: { not: null } }, _count: { _all: true } }),
    prisma.themeSubmission.findMany({ orderBy: { createdAt: "desc" }, take: 200, select: ADMIN_SUBMISSION_SELECT }),
  ]);
  const counts = new Map(usage.map((entry) => [entry.theme, Number(entry._count?._all ?? 0)]));
  return { themes: themes.map((row) => adminTheme(row, counts.get(row.id) ?? 0)), submissions: submissions.map(adminSubmission) };
}

function previousDefinition(row) {
  if (!row || !isPlain(row.data)) return null;
  return themeFromData(row.data);
}

export async function submissionDetail(prisma, id) {
  const row = await prisma.themeSubmission.findUnique({ where: { id }, select: ADMIN_SUBMISSION_SELECT });
  if (!row) return null;
  const [events, previous, slug] = await Promise.all([
    prisma.themeEvent.findMany({ where: { submissionId: id }, orderBy: { createdAt: "desc" }, take: 100, select: EVENT_SELECT }),
    prisma.theme.findUnique({ where: { id: row.slug }, select: ADMIN_THEME_SELECT }),
    prisma.themeSlug.findUnique({ where: { slug: row.slug }, select: { ownerId: true } }),
  ]);
  const current = canonicalTheme(row.snapshot);
  const readiness = publishReadiness(row, { slugOwnerId: slug?.ownerId ?? null, existing: previous });
  return {
    submission: adminSubmission(row),
    events: await publicEvents(prisma, events),
    diff: {
      previous: previous ? { id: previous.id, version: previous.version ?? null, status: themeStatus(previous), source: previous.source ?? null } : null,
      ...compareThemes(previousDefinition(previous), current.ok ? current.theme : row.snapshot),
    },
    validationNow: current.ok ? { ok: true, errors: [] } : { ok: false, errors: [...current.errors, ...current.cssErrors] },
    readiness: {
      ok: readiness.ok,
      mode: readiness.mode,
      problems: readiness.problems.map(({ code, message, mismatches }) => ({ code, message, mismatches: mismatches ?? [] })),
      snapshotHash: readiness.hash,
      manualAvailable: readiness.manualAvailable,
    },
    previewPath: `/shop/theme-preview/submission/${row.id}`,
  };
}

export async function themeDetail(prisma, id) {
  const row = await prisma.theme.findUnique({ where: { id }, select: ADMIN_THEME_SELECT });
  if (!row) return null;
  const [shops, events] = await Promise.all([
    prisma.shop.count({ where: { theme: id } }),
    prisma.themeEvent.findMany({ where: { themeId: id }, orderBy: { createdAt: "desc" }, take: 100, select: EVENT_SELECT }),
  ]);
  return { theme: adminTheme(row, shops), events: await publicEvents(prisma, events) };
}

async function commit(prisma, work) {
  try {
    await prisma.$transaction(work);
    return null;
  } catch (error) {
    if (error instanceof ReviewConflict) return failure(409, error.message);
    throw error;
  }
}

async function reloadSubmission(prisma, id) {
  const row = await prisma.themeSubmission.findUnique({ where: { id }, select: ADMIN_SUBMISSION_SELECT });
  return { ok: true, status: 200, submission: row ? adminSubmission(row) : null };
}

async function refreshSubmission({ prisma, admin, app, row, reader, repo, now }) {
  if (!row.prNumber) return failure(409, "This submission has no pull request");
  if (!repo || !reader) return failure(503, "Theme submissions are not configured");
  let pull;
  try {
    pull = await reader.getPull(repo, row.prNumber);
  } catch (error) {
    const message = String(error?.message ?? "GitHub could not be reached").slice(0, 200);
    await prisma.$transaction(async (tx) => {
      await tx.themeSubmission.update({ where: { id: row.id }, data: { lastError: message, lastSyncAt: now } });
      await tx.themeEvent.create({ data: adminEvent({ submissionId: row.id, draftId: row.draftId, admin, action: "admin_refresh_failed", detail: { code: String(error?.code ?? "error") } }) });
      await audit(tx, admin, app, { action: "submission_refresh_failed", targetType: "theme_submission", targetId: row.id, detail: { code: String(error?.code ?? "error") } });
    });
    return failure(error?.code === "rate_limited" ? 429 : 502, message);
  }

  const state = pullSummary(pull);
  const data = { prState: state.prState, prMergedAt: state.prMergedAt, mergeCommitSha: state.mergeCommitSha, lastSyncAt: now, lastError: null };
  if (state.headSha) data.headSha = state.headSha;
  const events = [];
  const validation = isPlain(row.validation) ? { ...row.validation } : {};
  const submittedSha = validation.submittedHeadSha ?? row.headSha;
  if (state.headSha && submittedSha && state.headSha !== submittedSha && validation.headChanged !== true) {
    validation.headChanged = true;
    data.validation = validation;
    events.push(adminEvent({ submissionId: row.id, draftId: row.draftId, admin, action: "pr_head_changed", detail: { from: submittedSha, to: state.headSha } }));
  }
  if (state.prState !== row.prState) {
    events.push(adminEvent({ submissionId: row.id, draftId: row.draftId, admin, action: `pr_${state.prState}`, detail: { from: row.prState, to: state.prState } }));
  }
  if (typeof reader.listPullFiles === "function") {
    const files = await checkPullFiles({ reader, repo, row, now });
    const before = isPlain(validation.prFiles) && Array.isArray(validation.prFiles.outside) ? validation.prFiles.outside : [];
    validation.prFiles = files;
    data.validation = validation;
    if (files.outside.length && files.outside.join("\n") !== before.join("\n")) {
      events.push(adminEvent({ submissionId: row.id, draftId: row.draftId, admin, action: "pr_outside_files", detail: { files: files.outside } }));
    }
  }
  let check = null;
  if (state.prState === "merged") {
    check = await checkMergedContent({ submission: { ...row, ...data }, reader, repo, now });
    data.contentCheck = check;
    events.push(
      adminEvent({
        submissionId: row.id,
        draftId: row.draftId,
        admin,
        action: "content_checked",
        detail: { status: check.status, commit: check.commit, mismatches: check.mismatches ?? [] },
      })
    );
  }
  events.push(adminEvent({ submissionId: row.id, draftId: row.draftId, admin, action: "admin_refresh", detail: { prState: state.prState } }));

  await prisma.$transaction(async (tx) => {
    await tx.themeSubmission.update({ where: { id: row.id }, data });
    if (state.prState === "closed" && OPEN_STATUSES.includes(row.status)) {
      const withdrawn = await tx.themeSubmission.updateMany({ where: { id: row.id, status: { in: OPEN_STATUSES } }, data: { status: "withdrawn" } });
      if (withdrawn.count) {
        events.push({ submissionId: row.id, draftId: row.draftId, themeId: null, actorId: null, actorKind: "system", action: "withdrawn", detail: { reason: "pull request closed without merge" } });
        if (row.draftId) await tx.themeDraft.updateMany({ where: { id: row.draftId, status: { in: LOCKED_DRAFT } }, data: { status: "draft" } });
      }
    }
    await tx.themeEvent.createMany({ data: events });
    await audit(tx, admin, app, {
      action: "submission_refresh",
      targetType: "theme_submission",
      targetId: row.id,
      detail: { prState: state.prState, contentCheck: check?.status ?? null, outsideFiles: validation.prFiles?.outside?.length ?? null },
    });
  });
  return reloadSubmission(prisma, row.id);
}

async function publishSubmission({ prisma, admin, app, row, input, now }) {
  const [slug, existing] = await Promise.all([
    prisma.themeSlug.findUnique({ where: { slug: row.slug }, select: { ownerId: true } }),
    prisma.theme.findUnique({ where: { id: row.slug }, select: ADMIN_THEME_SELECT }),
  ]);
  const ready = publishReadiness(row, { slugOwnerId: slug?.ownerId ?? null, existing, input });
  if (!ready.ok) {
    const first = ready.problems[0];
    await audit(prisma, admin, app, {
      action: "submission_publish_refused",
      targetType: "theme_submission",
      targetId: row.id,
      detail: { problems: ready.problems.map(({ code }) => code), confirmManual: input.confirmManual === true },
    });
    return failure(first.code === "invalid" ? 422 : 409, first.message, { problems: ready.problems.map(({ code, message }) => ({ code, message })) });
  }
  const theme = ready.theme;
  const extra = { submissionId: row.id, publishMode: ready.mode, snapshotHash: ready.hash };
  if (ready.mode === "merged") extra.commit = row.mergeCommitSha;
  const fields = {
    name: theme.meta.name || row.slug,
    author: theme.meta.author ?? null,
    image: null,
    data: storedThemeData(theme, extra),
    source: "submission",
    status: "published",
    version: theme.meta.version ?? row.version,
    submissionId: row.id,
    publishedAt: now,
    publishedBy: admin.id,
    publishMode: ready.mode,
  };
  const conflict = await commit(prisma, async (tx) => {
    const moved = await tx.themeSubmission.updateMany({
      where: { id: row.id, status: "approved" },
      data: { status: "published", publishMode: ready.mode, publishedAt: now, publishedBy: admin.id },
    });
    if (!moved.count) throw new ReviewConflict("The submission changed while publishing. Reload and try again.");
    await tx.theme.upsert({
      where: { id: row.slug },
      create: { id: row.slug, ...fields, visibility: "public", proOnly: false, createdAt: now },
      update: fields,
    });
    if (row.draftId) await tx.themeDraft.updateMany({ where: { id: row.draftId, status: { in: LOCKED_DRAFT } }, data: { status: DRAFT_STATUS.published } });
    const detail = { mode: ready.mode, snapshotHash: ready.hash, commit: extra.commit ?? null, version: fields.version, previousSubmissionId: existing?.submissionId ?? null };
    await tx.themeEvent.create({ data: adminEvent({ submissionId: row.id, draftId: row.draftId, themeId: row.slug, admin, action: "published", detail }) });
    await audit(tx, admin, app, { action: "submission_publish", targetType: "theme_submission", targetId: row.id, detail: { themeId: row.slug, ...detail } });
  });
  if (conflict) return conflict;
  return reloadSubmission(prisma, row.id);
}

export async function runSubmissionAction({ prisma, admin, app, id, input, reader = null, repo = null, now = new Date(), env = process.env }) {
  const row = await prisma.themeSubmission.findUnique({ where: { id }, select: ADMIN_SUBMISSION_SELECT });
  if (!row) return failure(404, "Submission not found");
  if (input.action === "refresh") return refreshSubmission({ prisma, admin, app, row, reader, repo, now });

  const rule = SUBMISSION_TRANSITIONS[input.action];
  if (!rule.from.includes(row.status)) {
    if (input.action === "publish") {
      await audit(prisma, admin, app, { action: "submission_publish_refused", targetType: "theme_submission", targetId: row.id, detail: { problems: ["status"], status: row.status } });
    }
    return failure(409, `A submission that is ${row.status.replace("_", " ")} cannot be moved with ${input.action.replace("_", " ")}`);
  }
  if ((input.action === "approve" || input.action === "publish") && row.ownerId === admin.id && selfReviewBlocked(env)) {
    await audit(prisma, admin, app, { action: "submission_self_review_refused", targetType: "theme_submission", targetId: row.id, detail: { requested: input.action } });
    return failure(403, "Another theme admin has to approve and publish your own submission");
  }
  if (input.action === "publish") return publishSubmission({ prisma, admin, app, row, input, now });
  if (input.action === "approve") {
    const current = canonicalTheme(row.snapshot);
    if (!current.ok) return failure(422, "The snapshot no longer passes validation", { errors: [...current.errors, ...current.cssErrors] });
  }

  const data = { status: rule.to, reviewedBy: admin.id, reviewedAt: now };
  if (input.action === "reject") data.reviewNote = input.reason;
  if (input.action === "start_review") data.reviewNote = null;
  const detail = { from: row.status, to: rule.to };
  if (input.reason) detail.reason = input.reason;

  const conflict = await commit(prisma, async (tx) => {
    const moved = await tx.themeSubmission.updateMany({ where: { id: row.id, status: row.status }, data });
    if (!moved.count) throw new ReviewConflict("The submission changed in the meantime. Reload and try again.");
    if (row.draftId && DRAFT_STATUS[rule.to]) {
      await tx.themeDraft.updateMany({ where: { id: row.draftId, status: { in: LOCKED_DRAFT } }, data: { status: DRAFT_STATUS[rule.to] } });
    }
    await tx.themeEvent.create({ data: adminEvent({ submissionId: row.id, draftId: row.draftId, admin, action: rule.event, detail }) });
    await audit(tx, admin, app, { action: `submission_${input.action}`, targetType: "theme_submission", targetId: row.id, detail });
  });
  if (conflict) return conflict;
  return reloadSubmission(prisma, row.id);
}

function metadataUpdate(row, meta) {
  const data = isPlain(row.data) ? clone(row.data) : {};
  if (isPlain(data.definition)) data.definition.meta = { ...(isPlain(data.definition.meta) ? data.definition.meta : {}), ...meta };
  if (meta.description !== undefined) data.description = meta.description || null;
  if (meta.tags !== undefined) data.tags = meta.tags;
  data.adminMeta = { ...(isPlain(data.adminMeta) ? data.adminMeta : {}), ...meta };
  const update = { data };
  if (meta.name !== undefined) update.name = meta.name;
  return update;
}

export async function runThemeAction({ prisma, admin, app, id, input }) {
  const row = await prisma.theme.findUnique({ where: { id }, select: ADMIN_THEME_SELECT });
  if (!row) return failure(404, "Theme not found");
  const status = themeStatus(row);
  const rule = THEME_TRANSITIONS[input.action];
  let detail;
  let event;

  const conflict = await commit(prisma, async (tx) => {
    if (rule) {
      if (!rule.from.includes(status)) throw new ReviewConflict(`A theme that is ${status} cannot be moved with ${input.action}`);
      const moved = await tx.theme.updateMany({ where: { id, status: row.status }, data: { status: rule.to } });
      if (!moved.count) throw new ReviewConflict("The theme changed in the meantime. Reload and try again.");
      if (row.submissionId && input.action === "withdraw") {
        await tx.themeSubmission.updateMany({ where: { id: row.submissionId, status: "published" }, data: { status: "withdrawn" } });
      }
      if (row.submissionId && input.action === "restore") {
        await tx.themeSubmission.updateMany({ where: { id: row.submissionId, status: "withdrawn" }, data: { status: "published" } });
      }
      event = rule.event;
      detail = { from: status, to: rule.to };
      if (input.reason) detail.reason = input.reason;
    } else if (input.action === "edit_metadata") {
      await tx.theme.update({ where: { id }, data: metadataUpdate(row, input.meta) });
      event = THEME_EDITS.edit_metadata;
      const before = adminTheme(row);
      detail = { before: Object.fromEntries(Object.keys(input.meta).map((key) => [key, before[key]])), after: input.meta };
    } else if (input.action === "set_premium") {
      await tx.theme.update({ where: { id }, data: { proOnly: input.proOnly, premiumManaged: true } });
      event = THEME_EDITS.set_premium;
      detail = { from: Boolean(row.proOnly), to: input.proOnly };
    } else {
      await tx.theme.update({ where: { id }, data: { visibility: input.visibility } });
      event = THEME_EDITS.set_visibility;
      detail = { from: row.visibility ?? "public", to: input.visibility };
    }
    await tx.themeEvent.create({ data: adminEvent({ submissionId: row.submissionId ?? null, themeId: id, admin, action: event, detail }) });
    await audit(tx, admin, app, { action: `theme_${input.action}`, targetType: "theme", targetId: id, detail });
  });
  if (conflict) return conflict;
  const detailView = await themeDetail(prisma, id);
  return { ok: true, status: 200, ...detailView };
}

export const SLUG_ACTIONS = ["release_slug", "transfer_slug"];
const SLUG = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const USER_ID = /^[A-Za-z0-9_-]{1,64}$/;
const SLUG_BLOCKING = ["submitted", "in_review", "approved"];

export function validSlug(slug) {
  return typeof slug === "string" && SLUG.test(slug);
}

export function parseSlugInput(body) {
  if (!isPlain(body)) return { error: "Request body must be a JSON object" };
  if (!SLUG_ACTIONS.includes(body.action)) return { error: "Unknown action" };
  const reason = cleanText(body.reason);
  if (reason.length < REVIEW_LIMITS.reasonMin || reason.length > REVIEW_LIMITS.reasonMax) {
    return { error: `A reason of ${REVIEW_LIMITS.reasonMin} to ${REVIEW_LIMITS.reasonMax} characters is required` };
  }
  const input = { action: body.action, reason };
  if (body.action === "transfer_slug") {
    if (typeof body.toUserId !== "string" || !USER_ID.test(body.toUserId)) return { error: "toUserId must be a user id" };
    input.toUserId = body.toUserId;
  }
  return { input };
}

export async function slugClaims(prisma, { take = 200 } = {}) {
  const rows = await prisma.themeSlug.findMany({
    where: { ownerId: { not: null } },
    orderBy: { createdAt: "desc" },
    take,
    select: { slug: true, ownerId: true, createdAt: true, owner: { select: { name: true, discordUsername: true } } },
  });
  return rows.map((row) => ({
    slug: row.slug,
    ownerId: row.ownerId,
    owner: row.owner?.discordUsername ?? row.owner?.name ?? null,
    createdAt: row.createdAt,
  }));
}

export async function runSlugAction({ prisma, admin, app, slug, input }) {
  if (!validSlug(slug)) return failure(404, "Slug not found");
  const claim = await prisma.themeSlug.findUnique({ where: { slug }, select: { slug: true, ownerId: true } });
  if (!claim) return failure(404, "Slug not found");
  if (!claim.ownerId) return failure(409, "Reserved platform slugs cannot be released or transferred");
  const live = await prisma.themeSubmission.findFirst({ where: { slug, status: { in: SLUG_BLOCKING } }, select: { id: true, status: true } });
  if (live) return failure(409, `Submission ${live.id} for this slug is ${live.status.replace("_", " ")}. Reject it first.`);
  let target = null;
  if (input.action === "release_slug") {
    const theme = await prisma.theme.findUnique({ where: { id: slug }, select: { id: true } });
    if (theme) return failure(409, "A theme is published under this slug. Transfer the slug instead of releasing it.");
  } else {
    if (input.toUserId === claim.ownerId) return failure(409, "The slug already belongs to this user");
    target = await prisma.user.findUnique({ where: { id: input.toUserId }, select: { id: true, deletedAt: true } });
    if (!target || target.deletedAt) return failure(404, "The new owner was not found");
  }
  const detail = { slug, from: claim.ownerId, to: target?.id ?? null, reason: input.reason };
  const conflict = await commit(prisma, async (tx) => {
    const moved =
      input.action === "release_slug"
        ? await tx.themeSlug.deleteMany({ where: { slug, ownerId: claim.ownerId } })
        : await tx.themeSlug.updateMany({ where: { slug, ownerId: claim.ownerId }, data: { ownerId: target.id } });
    if (!moved.count) throw new ReviewConflict("The slug changed in the meantime. Reload and try again.");
    await tx.themeEvent.create({
      data: { submissionId: null, draftId: null, themeId: null, actorId: admin.id, actorKind: "admin", action: input.action === "release_slug" ? "slug_released" : "slug_transferred", detail },
    });
    await audit(tx, admin, app, { action: input.action, targetType: "theme_slug", targetId: slug, detail });
  });
  if (conflict) return conflict;
  return { ok: true, status: 200, slugs: await slugClaims(prisma) };
}
