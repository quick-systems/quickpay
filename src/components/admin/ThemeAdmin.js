"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { signIn } from "next-auth/react";

import PreviewGallery, { PreviewImage } from "@/components/PreviewGallery";
import { coverPreview, galleryScenes } from "@/lib/gallery";
import {
  ADMIN_PAGE_SIZE,
  ADMIN_SUBMISSION_SORTS,
  ADMIN_THEME_SORTS,
  countByStatus,
  filterAdminSubmissions,
  filterAdminThemes,
  OPEN_REVIEW_STATUSES,
  paginate,
  sortAdminSubmissions,
  sortAdminThemes,
  themeActionConfirm,
} from "@/lib/theme-admin-view";

const BRANDS = {
  quickshop: {
    label: "QUICKSHOP ADMIN",
    accent: "text-purple-500",
    hover: "hover:border-purple-500/40",
    primary: "bg-purple-600 hover:bg-purple-500",
    ring: "focus:border-purple-500/50",
    focus: "focus-visible:ring-purple-500/60",
    active: "border-purple-500/60 bg-purple-500/15 text-white",
    gallery: "border-purple-500",
  },
  quickpay: {
    label: "QUICKPAY ADMIN",
    accent: "text-[#b66dff]",
    hover: "hover:border-[#b66dff]/40",
    primary: "bg-[#8b3dff] hover:bg-[#b66dff]",
    ring: "focus:border-[#b66dff]/50",
    focus: "focus-visible:ring-[#b66dff]/60",
    active: "border-[#b66dff]/60 bg-[#b66dff]/15 text-white",
    gallery: "border-[#b66dff]",
  },
};

const REVIEW_LABELS = {
  submitted: "Submitted",
  in_review: "In review",
  approved: "Approved",
  merging: "Merging",
  merged: "Merged",
  merge_failed: "Merge failed",
  publishing: "Publishing",
  publish_failed: "Publish failed",
  rejected: "Rejected",
  published: "Published",
  withdrawn: "Withdrawn",
  error: "Error",
};

const REVIEW_STYLES = {
  submitted: "border-sky-500/30 text-sky-400",
  in_review: "border-amber-500/30 text-amber-400",
  approved: "border-emerald-500/30 text-emerald-400",
  merging: "border-sky-500/30 text-sky-400",
  merged: "border-emerald-500/30 text-emerald-400",
  merge_failed: "border-red-500/40 text-red-400",
  publishing: "border-sky-500/30 text-sky-400",
  publish_failed: "border-red-500/40 text-red-400",
  rejected: "border-red-500/30 text-red-400",
  published: "border-purple-500/40 text-purple-400",
  withdrawn: "border-white/10 text-white/30",
  error: "border-red-500/40 text-red-400",
  hidden: "border-amber-500/30 text-amber-400",
  retired: "border-white/10 text-white/30",
};

const THEME_LABELS = { published: "Published", hidden: "Hidden", withdrawn: "Withdrawn", retired: "Retired" };
const PR_LABELS = { open: "Open", closed: "Closed", merged: "Merged" };
const CHECK_LABELS = {
  match: "Merged files match the approved snapshot",
  mismatch: "Merged files differ from the approved snapshot",
  missing: "Theme files are missing in the merged commit",
  invalid: "Merged files do not pass validation",
  not_merged: "Not merged yet",
  error: "Merged files could not be read",
};

const CHECK_RUN_LABELS = {
  success: { text: "GitHub Actions validate passed", tone: "text-emerald-400" },
  failure: { text: "GitHub Actions validate failed", tone: "text-[#ed4245]" },
  pending: { text: "GitHub Actions validate is running", tone: "text-amber-400" },
  missing: { text: "GitHub Actions validate has not run on this commit yet", tone: "text-amber-400" },
  unknown: { text: "GitHub Actions status could not be read", tone: "text-white/40" },
};
const MERGE_STATES = ["merging", "merged", "publishing", "publish_failed", "published"];

function syncState(submission) {
  if (submission.status === "published") return { text: `Live in quickshop since ${when(submission.publishedAt)}`, tone: "text-emerald-400" };
  if (submission.status === "publishing") return { text: "Merged. Publishing to quickshop...", tone: "text-sky-400" };
  if (submission.status === "merged") return { text: "Merged. Not live in quickshop yet.", tone: "text-amber-400" };
  if (submission.status === "publish_failed") return { text: "Merged, but not live in quickshop. Retry publish when the cause is fixed.", tone: "text-[#ed4245]" };
  if (submission.status === "merging") return { text: "Merging on GitHub...", tone: "text-sky-400" };
  return { text: "Not merged", tone: "text-white/40" };
}

function AppStatus({ look }) {
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  async function check() {
    setBusy(true);
    try {
      const data = await call("/api/admin/theme-app");
      setState(data.app);
    } catch (err) {
      setState({ ok: false, config: { ok: false, problems: [{ code: "request", message: err.message }] }, access: null });
    } finally {
      setBusy(false);
    }
  }
  const problems = state ? [...(state.config?.problems ?? []).map((problem) => problem.message), ...(state.access && !state.access.ok ? [state.access.message] : [])] : [];
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3 text-xs">
      <button onClick={check} disabled={busy} className={`inline-flex items-center gap-2 ${button} ${look.hover} ${look.focus}`}>
        {busy ? <Spinner /> : null}
        {busy ? "Checking GitHub App..." : "Check GitHub App"}
      </button>
      {state ? (
        <span role="status" className={state.ok ? "font-medium text-emerald-400" : "font-medium text-[#ff8a8c]"}>
          {state.ok ? `GitHub App ready: authenticated and allowed on ${state.access?.repository}` : `GitHub App not ready: ${problems.join(". ")}`}
        </span>
      ) : null}
    </div>
  );
}

function Spinner() {
  return <span className="inline-block h-3 w-3 shrink-0 animate-spin rounded-full border-2 border-white/30 border-t-white motion-reduce:animate-none" aria-hidden="true" />;
}

const when = (value) =>
  value
    ? new Date(value).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : "-";

const button =
  "cursor-pointer rounded-lg border border-white/10 px-3 py-1.5 text-xs font-semibold text-white/70 outline-none transition-colors duration-200 hover:text-white focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-40";
const field = "w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none transition-colors duration-200 placeholder:text-white/25";
const select = "cursor-pointer rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs font-semibold text-white/70 outline-none transition-colors duration-200 hover:border-white/25";
const th = "sticky top-0 z-[1] bg-[#111114] px-4 py-3";
const td = "px-4 py-3 align-top";
const sectionLabel = "font-mono text-[10px] tracking-[0.24em] text-white/30";

function Badge({ status, label }) {
  return (
    <span className={`whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${REVIEW_STYLES[status] ?? "border-white/10 text-white/50"}`}>
      {label ?? status}
    </span>
  );
}

async function call(url, body) {
  const init = body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const problems = Array.isArray(data.problems) ? data.problems.map((problem) => problem.message).filter(Boolean) : [];
    const message = typeof data.message === "string" ? data.message : `Request failed (${res.status})`;
    throw new Error([message, ...problems.slice(1)].join(". "));
  }
  return data;
}

function Confirm({ request, look, busy, onConfirm, onCancel }) {
  const titleId = useId();
  const confirmRef = useRef(null);
  const latest = useRef({ busy, onCancel });

  useEffect(() => {
    latest.current = { busy, onCancel };
  }, [busy, onCancel]);

  useEffect(() => {
    if (!request) return;
    const previous = document.activeElement;
    const frame = requestAnimationFrame(() => confirmRef.current?.focus());
    const onKey = (event) => {
      if (event.key === "Escape" && !latest.current.busy) latest.current.onCancel();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKey);
      if (previous && typeof previous.focus === "function") previous.focus();
    };
  }, [request]);

  if (!request) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center" onClick={() => !busy && onCancel()}>
      <div role="alertdialog" aria-modal="true" aria-labelledby={titleId} onClick={(event) => event.stopPropagation()} className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0d0d0f] p-6 shadow-2xl">
        <h2 id={titleId} className="text-lg font-bold text-white">
          {request.title}
        </h2>
        <p className="mt-2 text-sm font-medium text-white/60">{request.text}</p>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onCancel} disabled={busy} className={`${button} ${look.hover} ${look.focus} px-4 py-2 text-sm`}>
            Cancel
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`cursor-pointer rounded-lg px-4 py-2 text-sm font-bold text-white outline-none transition-colors duration-200 focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-60 ${
              request.danger ? "bg-[#ed4245] hover:bg-[#d83c3e] focus-visible:ring-red-400/60" : `${look.primary} ${look.focus}`
            }`}
          >
            {busy ? "Working..." : request.confirm}
          </button>
        </div>
      </div>
    </div>
  );
}

function Pager({ view, onPage, look, noun }) {
  if (view.total <= ADMIN_PAGE_SIZE) return null;
  return (
    <nav aria-label={`${noun} pages`} className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-white/40">
      <span>
        {view.from} to {view.to} of {view.total}
      </span>
      <span className="flex items-center gap-2">
        <button type="button" disabled={view.page <= 1} onClick={() => onPage(view.page - 1)} className={`${button} ${look.hover} ${look.focus}`}>
          Previous
        </button>
        <span className="font-mono text-white/50">
          {view.page} / {view.pages}
        </span>
        <button type="button" disabled={view.page >= view.pages} onClick={() => onPage(view.page + 1)} className={`${button} ${look.hover} ${look.focus}`}>
          Next
        </button>
      </span>
    </nav>
  );
}

function TableSkeleton({ rows = 5 }) {
  return (
    <div className="mt-4 overflow-hidden rounded-2xl border border-white/10" aria-hidden="true">
      <div className="h-10 bg-white/[0.03]" />
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="flex items-center gap-4 border-t border-white/5 px-4 py-3">
          <div className="skeleton h-10 w-16 rounded-md" />
          <div className="flex-1">
            <div className="skeleton h-3 w-40" />
            <div className="skeleton mt-2 h-2.5 w-24" />
          </div>
          <div className="skeleton h-5 w-20 rounded-full" />
          <div className="skeleton h-7 w-24 rounded-lg" />
        </div>
      ))}
    </div>
  );
}

function Empty({ text, action }) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-10 text-center">
      <p className="text-sm text-white/40">{text}</p>
      {action}
    </div>
  );
}

export function ThemeAdminGate({ status, brand = "quickshop" }) {
  const look = BRANDS[brand] ?? BRANDS.quickshop;
  const signedOut = status === 401;
  return (
    <div className="flex min-h-screen items-center justify-center px-6">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0d0d0f] p-8">
        <p className={`font-mono text-xs tracking-[0.3em] ${look.accent}`}>{look.label}</p>
        <h1 className="mt-4 text-2xl font-black text-white">Themes</h1>
        <p className="mt-2 text-sm font-medium text-white/50">
          {signedOut
            ? "Theme management needs a signed-in Discord account with the themes_admin role."
            : "Your Discord account does not have the themes_admin role, so theme management is not available."}
        </p>
        <p className="mt-2 text-xs font-medium text-white/30">The admin stats password does not grant access to this section.</p>
        <div className="mt-6 flex flex-wrap gap-2">
          {signedOut ? (
            <button
              onClick={() => signIn("discord", { callbackUrl: "/admin/themes" })}
              className={`cursor-pointer rounded-xl px-5 py-2.5 text-sm font-bold text-white outline-none transition-colors duration-200 focus-visible:ring-2 ${look.primary} ${look.focus}`}
            >
              Sign in with Discord
            </button>
          ) : null}
          <a href="/admin" className={`${button} ${look.hover} ${look.focus}`}>
            Back to admin
          </a>
        </div>
      </div>
    </div>
  );
}

function SubmissionDetail({ id, look, previewBase, onChanged, onClose }) {
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [reason, setReason] = useState("");
  const [version, setVersion] = useState(0);
  const [pending, setPending] = useState(null);
  const panel = useRef(null);

  useEffect(() => {
    let cancelled = false;
    call(`/api/admin/theme-submissions/${encodeURIComponent(id)}`)
      .then((data) => {
        if (!cancelled) {
          setDetail(data);
          setError("");
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [id, version]);

  useEffect(() => {
    panel.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }, [id]);

  async function act(action, extra = {}) {
    setBusy(action);
    setError("");
    try {
      await call(`/api/admin/theme-submissions/${encodeURIComponent(id)}`, { action, ...extra });
      setReason("");
      setVersion((value) => value + 1);
      onChanged();
    } catch (err) {
      setError(err.message);
      setVersion((value) => value + 1);
      onChanged();
    } finally {
      setBusy("");
      setPending(null);
    }
  }

  if (!detail) {
    return (
      <div ref={panel} className="mt-6 scroll-mt-6 rounded-2xl border border-white/10 bg-[#0d0d0f] p-6 text-sm text-white/40">
        {error ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[#ed4245]">{error}</span>
            <span className="flex gap-2">
              <button type="button" onClick={() => setVersion((value) => value + 1)} className={`${button} ${look.hover} ${look.focus}`}>
                Try again
              </button>
              <button type="button" onClick={onClose} className={`${button} ${look.hover} ${look.focus}`}>
                Close
              </button>
            </span>
          </div>
        ) : (
          <div aria-busy="true">
            <div className="skeleton h-5 w-48" />
            <div className="skeleton mt-2 h-3 w-64" />
            <div className="mt-5 grid gap-4 lg:grid-cols-2">
              <div className="skeleton h-40 rounded-xl" />
              <div className="skeleton h-40 rounded-xl" />
            </div>
          </div>
        )}
      </div>
    );
  }

  const { submission, diff, readiness, events, validationNow, approveMerge } = detail;
  const status = submission.status;
  const previewUrl = `${previewBase}${detail.previewPath}`;
  const check = submission.contentCheck;
  const operation = submission.operation;
  const checks = approveMerge?.checks ? CHECK_RUN_LABELS[approveMerge.checks] ?? CHECK_RUN_LABELS.unknown : null;
  const sync = syncState(submission);
  const canMerge = Boolean(approveMerge?.available && approveMerge.configured && approveMerge.headSha && approveMerge.snapshotHash && validationNow.ok && !submission.headChanged);
  const mergeBlocker = !approveMerge?.available
    ? null
    : !approveMerge.configured
      ? `Approve & Merge needs the GitHub App: ${approveMerge.configProblems?.length ? approveMerge.configProblems.join(". ") : "check THEME_GITHUB_APP_ID, THEME_GITHUB_APP_INSTALLATION_ID and THEME_GITHUB_APP_PRIVATE_KEY in Vercel"}.`
      : submission.headChanged
        ? "The pull request changed after it was submitted. Refresh from GitHub and review the new commits."
        : !validationNow.ok
          ? "The snapshot does not pass validation."
          : null;
  const canRetryPublish = Boolean(detail.retryPublish && (["merged", "publish_failed", "publishing"].includes(status) || submission.prState === "merged"));
  const author = submission.author?.discordUsername || submission.author?.name || submission.author?.id;

  const ask = (request) => setPending(request);
  const confirmPending = () => {
    if (!pending) return;
    act(pending.action, pending.extra);
  };

  return (
    <div ref={panel} className="mt-6 scroll-mt-6 rounded-2xl border border-white/10 bg-[#0d0d0f] p-6" aria-labelledby={`submission-${submission.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p id={`submission-${submission.id}`} className="truncate text-lg font-bold text-white">
            {submission.name}
          </p>
          <p className="mt-1 font-mono text-xs text-white/35">
            {submission.slug} {submission.version}, submission {submission.id}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge status={status} label={REVIEW_LABELS[status]} />
          <button onClick={onClose} className={`${button} ${look.hover} ${look.focus}`}>
            Close
          </button>
        </div>
      </div>

      {error ? (
        <p role="alert" className="mt-4 rounded-lg border border-[#ed4245]/30 bg-[#ed4245]/10 px-3 py-2 text-sm font-medium text-[#ed4245]">
          {error}
        </p>
      ) : null}

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-white/10 p-4">
          <p className={sectionLabel}>REVIEW</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              disabled={Boolean(busy) || !canMerge}
              aria-busy={busy === "approve_merge"}
              onClick={() =>
                ask({
                  action: "approve_merge",
                  extra: { headSha: approveMerge.headSha, snapshotHash: approveMerge.snapshotHash },
                  title: `Approve & Merge ${submission.name}?`,
                  text: `This approves pull request #${submission.prNumber} at commit ${approveMerge.headSha?.slice(0, 7) ?? ""}, squash merges it into main after GitHub checks pass, and publishes the theme to every shop owner. It stops if anything changed since you opened it.`,
                  confirm: "Approve & Merge",
                  danger: false,
                })
              }
              className={`inline-flex cursor-pointer items-center gap-2 rounded-lg px-4 py-2 text-sm font-bold text-white outline-none transition-colors duration-200 focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-40 ${look.primary} ${look.focus}`}
            >
              {busy === "approve_merge" ? <Spinner /> : null}
              {busy === "approve_merge" ? "Merging and publishing..." : "Approve & Merge"}
            </button>
            {status === "submitted" ? (
              <button disabled={Boolean(busy)} onClick={() => act("start_review")} className={`${button} ${look.hover} ${look.focus}`}>
                {busy === "start_review" ? "Marking..." : "Mark in review"}
              </button>
            ) : null}
          </div>
          {mergeBlocker ? <p className="mt-2 text-xs font-medium text-amber-400">{mergeBlocker}</p> : null}
          <label className="mt-3 block">
            <span className="sr-only">Reason for rejecting</span>
            <textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={1000}
              rows={3}
              placeholder="Reason for rejecting (shown to the author)"
              className={`${field} ${look.ring}`}
            />
          </label>
          <div className="mt-2 flex items-center justify-between gap-2">
            <button
              disabled={Boolean(busy) || !["submitted", "in_review", "approved", "merge_failed"].includes(status) || reason.trim().length < 3}
              onClick={() =>
                ask({
                  action: "reject",
                  extra: { reason },
                  title: `Reject ${submission.name}?`,
                  text: "The author sees your reason and the draft becomes editable again. The pull request stays on GitHub.",
                  confirm: "Reject submission",
                  danger: true,
                })
              }
              className={`${button} hover:border-[#ed4245]/40 ${look.focus}`}
            >
              Reject with reason
            </button>
            <span className="font-mono text-[10px] text-white/30">{reason.length}/1000</span>
          </div>
          {submission.reviewNote ? <p className="mt-3 whitespace-pre-line text-xs font-medium text-red-300">Rejection reason: {submission.reviewNote}</p> : null}
          {!validationNow.ok ? (
            <ul className="mt-3 list-disc pl-5 text-xs text-red-300">
              {validationNow.errors.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-xs font-medium text-emerald-400/80">Validation passes with the current rules.</p>
          )}
        </div>

        <div className="rounded-xl border border-white/10 p-4">
          <p className={sectionLabel}>GITHUB AND PUBLISHING</p>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
            <dt className="text-white/35">Author</dt>
            <dd className="min-w-0 truncate text-white/70">
              {author}
              {submission.githubLogin ? ` (GitHub ${submission.githubLogin})` : ""}
            </dd>
            <dt className="text-white/35">Pull request</dt>
            <dd className="min-w-0 truncate text-white/70">
              {submission.prNumber ? `#${submission.prNumber}` : "none"}, {PR_LABELS[submission.prState] ?? "unknown"}
              {submission.headSha ? `, commit ${submission.headSha.slice(0, 7)}` : ""}
            </dd>
            <dt className="text-white/35">Checks</dt>
            <dd className={`min-w-0 ${checks ? checks.tone : "text-white/40"}`}>{checks ? checks.text : operation?.checks === "success" ? "GitHub Actions validate passed" : "Not checked now"}</dd>
            <dt className="text-white/35">Quickshop</dt>
            <dd className={`min-w-0 ${sync.tone}`}>{sync.text}</dd>
            {submission.mergeCommitSha ? (
              <>
                <dt className="text-white/35">Merge commit</dt>
                <dd className="min-w-0 font-mono text-white/70">{submission.mergeCommitSha.slice(0, 12)}</dd>
              </>
            ) : null}
          </dl>
          {operation && operation.result === "failed" ? (
            <p role="status" className="mt-3 rounded-lg border border-[#ed4245]/30 bg-[#ed4245]/10 px-3 py-2 text-xs font-medium text-[#ff8a8c]">
              {operation.kind === "merge" ? "Approve & Merge stopped" : "Publish stopped"}
              {operation.finishedAt ? ` (${when(operation.finishedAt)})` : ""}: {operation.message}
            </p>
          ) : null}
          {MERGE_STATES.includes(status) && operation?.review && operation.review !== "approved" && operation.review !== "skipped" ? (
            <p className="mt-2 text-xs text-white/40">The GitHub approval review could not be added ({operation.review}); the merge itself followed every required check.</p>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-2">
            {submission.prUrl ? (
              <a href={submission.prUrl} target="_blank" rel="noopener noreferrer" className={`${button} ${look.hover} ${look.focus}`}>
                Pull request #{submission.prNumber}
              </a>
            ) : null}
            <button disabled={Boolean(busy) || !submission.prNumber} onClick={() => act("refresh")} className={`${button} ${look.hover} ${look.focus}`}>
              {busy === "refresh" ? "Refreshing..." : "Refresh from GitHub"}
            </button>
            {canRetryPublish ? (
              <button disabled={Boolean(busy)} aria-busy={busy === "publish"} onClick={() => act("publish")} className={`inline-flex items-center gap-2 ${button} ${look.hover} ${look.focus}`}>
                {busy === "publish" ? <Spinner /> : null}
                {busy === "publish" ? "Publishing..." : status === "publish_failed" ? "Retry publish" : "Publish merged theme"}
              </button>
            ) : null}
          </div>
          {submission.prMergedAt || submission.lastSyncAt ? (
            <p className="mt-3 text-xs text-white/40">
              {submission.prMergedAt ? `Merged ${when(submission.prMergedAt)}` : ""}
              {submission.prMergedAt && submission.lastSyncAt ? ", " : ""}
              {submission.lastSyncAt ? `checked on GitHub ${when(submission.lastSyncAt)}` : ""}
            </p>
          ) : null}
          {submission.headChanged ? <p className="mt-2 text-xs font-medium text-amber-400">The pull request changed after it was submitted.</p> : null}
          {submission.validation.outsideFiles.length ? (
            <p className="mt-2 text-xs font-medium text-[#ed4245]">The pull request changes files outside themes/{submission.slug}/: {submission.validation.outsideFiles.join(", ")}</p>
          ) : null}
          {submission.validation.warnings.map((warning) => (
            <p key={warning} className="mt-2 text-xs font-medium text-amber-400">{warning}</p>
          ))}
          {submission.validation.nearestPremium ? (
            <p className="mt-2 text-xs text-white/50">
              Closest premium theme: {submission.validation.nearestPremium.name} ({Math.round(submission.validation.nearestPremium.tokens * 100)}% of its design tokens and{" "}
              {Math.round(submission.validation.nearestPremium.css * 100)}% of its CSS declarations match). Compare it in the theme list before approving.
            </p>
          ) : null}
          {submission.lastError && operation?.result !== "failed" ? <p className="mt-2 text-xs font-medium text-[#ed4245]">{submission.lastError}</p> : null}
          {check ? (
            <div className="mt-3 text-xs">
              <p className={check.status === "match" ? "font-semibold text-emerald-400" : "font-semibold text-amber-400"}>
                {CHECK_LABELS[check.status] ?? check.status}
                {check.commit ? ` (commit ${check.commit.slice(0, 12)})` : ""}
              </p>
              {check.mismatches.length ? <p className="mt-1 text-white/50">Differs in: {check.mismatches.join(", ")}</p> : null}
              {check.status !== "match" && check.errors.length ? <p className="mt-1 text-white/40">{check.errors.join(" ")}</p> : null}
            </div>
          ) : null}
          {readiness.problems.length && ["merged", "publish_failed"].includes(status) ? (
            <ul className="mt-3 list-disc pl-5 text-xs text-white/40">
              {readiness.problems.map((problem) => (
                <li key={problem.code}>
                  {problem.message}
                  {problem.mismatches?.length ? `: ${problem.mismatches.join(", ")}` : ""}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>

      <div className="mt-6">
        <div className="flex items-baseline justify-between gap-4">
          <p className={sectionLabel}>PREVIEW (SUBMISSION SNAPSHOT)</p>
          <a href={previewUrl} target="_blank" rel="noopener noreferrer" className="rounded text-xs font-semibold text-white/50 outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-white/40">
            Open in a new tab
          </a>
        </div>
        {previewBase ? null : (
          <iframe title="Submission preview" src={previewUrl} loading="lazy" className="mt-3 h-[480px] w-full rounded-xl border border-white/10 bg-black" />
        )}
      </div>

      <div className="mt-6">
        <p className={sectionLabel}>
          CHANGES {diff.previous ? `AGAINST PUBLISHED ${diff.previous.version ?? ""}`.trim() : "(NEW THEME, NO PUBLISHED VERSION)"}
        </p>
        {diff.changes.length ? (
          <div className="mt-3 max-h-80 overflow-auto rounded-xl border border-white/10">
            <table className="w-full min-w-[560px] text-left text-xs">
              <thead className="font-mono text-[10px] tracking-[0.2em] text-white/35">
                <tr>
                  <th className={th}>FIELD</th>
                  <th className={th}>BEFORE</th>
                  <th className={th}>AFTER</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {diff.changes.map((change) => (
                  <tr key={change.path}>
                    <td className={`${td} font-mono text-white/60`}>{change.path}</td>
                    <td className={`${td} break-all text-red-300/80`}>{change.before ?? "-"}</td>
                    <td className={`${td} break-all text-emerald-300/80`}>{change.after ?? "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-2 text-xs text-white/30">No field changes.</p>
        )}
        {diff.css ? (
          <div className="mt-3 rounded-xl border border-white/10 p-3 font-mono text-[11px]">
            <p className="text-white/40">
              customCss {diff.css.beforeBytes} to {diff.css.afterBytes} bytes
            </p>
            {diff.css.removed.map((line) => (
              <p key={`r${line}`} className="break-all text-red-300/80">
                - {line}
              </p>
            ))}
            {diff.css.added.map((line) => (
              <p key={`a${line}`} className="break-all text-emerald-300/80">
                + {line}
              </p>
            ))}
          </div>
        ) : null}
      </div>

      <div className="mt-6">
        <p className={sectionLabel}>HISTORY</p>
        <ol className="mt-3 border-l border-white/10 pl-4 text-xs text-white/50">
          {events.map((event) => (
            <li key={event.id} className="relative pb-3 last:pb-0">
              <span aria-hidden="true" className="absolute -left-[21px] top-1 h-2 w-2 rounded-full bg-white/30" />
              <span className="font-mono text-white/30">{when(event.createdAt)}</span> {event.action.replace(/_/g, " ")} by {event.actor ?? event.actorKind}
              {event.detail?.reason ? `: ${event.detail.reason}` : ""}
            </li>
          ))}
          {!events.length ? <li>No events yet.</li> : null}
        </ol>
      </div>

      <Confirm request={pending} look={look} busy={Boolean(busy)} onConfirm={confirmPending} onCancel={() => setPending(null)} />
    </div>
  );
}

function ThemeRow({ theme, look, onChanged, onError, onConfirm }) {
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [history, setHistory] = useState(null);
  const [gallery, setGallery] = useState(false);
  const [meta, setMeta] = useState({ name: theme.name, description: theme.description, tags: theme.tags.join(", ") });
  const cover = coverPreview(theme);
  const scenes = galleryScenes(theme);

  async function act(body) {
    setBusy(true);
    onError("");
    try {
      await call(`/api/admin/themes/${encodeURIComponent(theme.id)}`, body);
      setEditing(false);
      setHistory(null);
      onChanged();
    } catch (err) {
      onError(`${theme.name}: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  const guarded = (body) => {
    const request = themeActionConfirm(theme, body);
    if (!request) return act(body);
    onConfirm({ ...request, run: () => act(body) });
  };

  async function toggleHistory() {
    if (history) return setHistory(null);
    try {
      const data = await call(`/api/admin/themes/${encodeURIComponent(theme.id)}`);
      setHistory(data.events ?? []);
    } catch (err) {
      onError(err.message);
    }
  }

  const tags = meta.tags
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);

  return (
    <>
      <tr className={busy ? "opacity-60 transition-opacity" : "transition-colors duration-150 hover:bg-white/[0.02]"}>
        <td className={td}>
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={() => setGallery(!gallery)}
              disabled={!scenes.length}
              aria-expanded={gallery}
              aria-label={scenes.length ? `${gallery ? "Hide" : "Show"} ${scenes.length} previews of ${theme.name}` : `${theme.name} has no previews`}
              className={`relative w-20 shrink-0 cursor-pointer overflow-hidden rounded-md border border-white/10 outline-none focus-visible:ring-2 disabled:cursor-default ${look.focus}`}
            >
              <PreviewImage item={cover} alt="" eager={false} sizes="80px" />
              {scenes.length > 1 ? <span className="absolute bottom-0.5 right-0.5 rounded bg-black/70 px-1 font-mono text-[9px] text-white/80">{scenes.length}</span> : null}
            </button>
            <div className="min-w-0">
              <p className="font-semibold text-white">{theme.name}</p>
              <p className="font-mono text-[11px] text-white/30">{theme.id}</p>
              {theme.tags.length ? <p className="mt-1 truncate text-[10px] text-white/30">{theme.tags.map((tag) => `#${tag}`).join(" ")}</p> : null}
            </div>
          </div>
        </td>
        <td className={`${td} text-white/50`}>{theme.author ?? "-"}</td>
        <td className={`${td} font-mono text-white/50`}>{theme.version ?? "-"}</td>
        <td className={`${td} whitespace-nowrap text-white/40`}>{when(theme.addedAt)}</td>
        <td className={td}>
          <Badge status={theme.status} label={THEME_LABELS[theme.status]} />
        </td>
        <td className={`${td} text-right font-mono tabular-nums text-white/60`}>{theme.shops}</td>
        <td className={td}>
          <button
            disabled={busy}
            onClick={() => guarded({ action: "set_premium", proOnly: !theme.proOnly })}
            aria-label={`${theme.proOnly ? "Pro only" : "Free"}, change premium for ${theme.name}`}
            className={`${button} ${look.hover} ${look.focus} ${theme.proOnly ? "border-purple-500/40 text-purple-300" : ""}`}
          >
            {theme.proOnly ? "Pro only" : "Free"}
          </button>
        </td>
        <td className={td}>
          <select
            value={theme.visibility}
            disabled={busy}
            aria-label={`Visibility of ${theme.name}`}
            onChange={(event) => guarded({ action: "set_visibility", visibility: event.target.value })}
            className={`${select} focus-visible:ring-2 ${look.focus}`}
          >
            <option value="public">Public</option>
            <option value="unlisted">Unlisted</option>
            <option value="hidden">Hidden</option>
          </select>
        </td>
        <td className={td}>
          <div className="flex flex-wrap gap-1.5">
            {theme.status === "published" ? (
              <button disabled={busy} onClick={() => guarded({ action: "hide" })} className={`${button} ${look.hover} ${look.focus}`}>
                Hide
              </button>
            ) : null}
            {["published", "hidden"].includes(theme.status) ? (
              <button disabled={busy} onClick={() => guarded({ action: "withdraw" })} className={`${button} hover:border-[#ed4245]/40 hover:text-[#ff8a8c] ${look.focus}`}>
                Withdraw
              </button>
            ) : null}
            {["hidden", "withdrawn"].includes(theme.status) ? (
              <button disabled={busy} onClick={() => guarded({ action: "restore" })} className={`${button} ${look.hover} ${look.focus}`}>
                Restore
              </button>
            ) : null}
            <button disabled={busy} aria-expanded={editing} onClick={() => setEditing(!editing)} className={`${button} ${look.hover} ${look.focus}`}>
              Edit
            </button>
            <button aria-expanded={Boolean(history)} onClick={toggleHistory} className={`${button} ${look.hover} ${look.focus}`}>
              History
            </button>
          </div>
        </td>
      </tr>
      {gallery && scenes.length ? (
        <tr>
          <td colSpan={9} className="px-4 pb-5">
            <div className="max-w-xl rounded-xl border border-white/10 p-4">
              <PreviewGallery scenes={scenes} name={theme.name} accent={look.gallery} />
            </div>
          </td>
        </tr>
      ) : null}
      {editing ? (
        <tr>
          <td colSpan={9} className="px-4 pb-4">
            <div className="grid gap-3 rounded-xl border border-white/10 p-3 md:grid-cols-3">
              <label className="block text-[11px] font-semibold text-white/50">
                Name
                <input value={meta.name} maxLength={100} onChange={(event) => setMeta({ ...meta, name: event.target.value })} placeholder="Name" className={`mt-1 ${field} ${look.ring}`} />
              </label>
              <label className="block text-[11px] font-semibold text-white/50">
                Description
                <input
                  value={meta.description}
                  maxLength={500}
                  onChange={(event) => setMeta({ ...meta, description: event.target.value })}
                  placeholder="Description"
                  className={`mt-1 ${field} ${look.ring}`}
                />
              </label>
              <label className="block text-[11px] font-semibold text-white/50">
                Tags
                <input value={meta.tags} onChange={(event) => setMeta({ ...meta, tags: event.target.value })} placeholder="tags, comma, separated" className={`mt-1 ${field} ${look.ring}`} />
              </label>
              <div className="flex gap-2 md:col-span-3">
                <button disabled={busy} onClick={() => act({ action: "edit_metadata", name: meta.name, description: meta.description, tags })} className={`${button} ${look.hover} ${look.focus}`}>
                  {busy ? "Saving..." : "Save metadata"}
                </button>
                <button disabled={busy} onClick={() => setEditing(false)} className={`${button} ${look.hover} ${look.focus}`}>
                  Cancel
                </button>
              </div>
            </div>
          </td>
        </tr>
      ) : null}
      {history ? (
        <tr>
          <td colSpan={9} className="px-4 pb-4">
            <ol className="space-y-1 rounded-xl border border-white/10 p-3 text-xs text-white/50">
              {history.map((event) => (
                <li key={event.id}>
                  <span className="font-mono text-white/30">{when(event.createdAt)}</span> {event.action.replace(/_/g, " ")} by {event.actor ?? event.actorKind}
                </li>
              ))}
              {!history.length ? <li>No events yet.</li> : null}
            </ol>
          </td>
        </tr>
      ) : null}
    </>
  );
}

function SlugClaims({ look }) {
  const [slugs, setSlugs] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [form, setForm] = useState({ slug: "", action: "release_slug", toUserId: "", reason: "" });

  useEffect(() => {
    let alive = true;
    call("/api/admin/theme-slugs")
      .then((data) => alive && setSlugs(data.slugs ?? []))
      .catch((err) => alive && setError(err.message));
    return () => {
      alive = false;
    };
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    if (busy || !form.slug) return;
    setBusy(form.slug);
    setError("");
    try {
      const body = { action: form.action, reason: form.reason };
      if (form.action === "transfer_slug") body.toUserId = form.toUserId.trim();
      const data = await call(`/api/admin/theme-slugs/${encodeURIComponent(form.slug)}`, body);
      setSlugs(data.slugs ?? []);
      setForm({ slug: "", action: "release_slug", toUserId: "", reason: "" });
    } catch (err) {
      setError(err.message);
    }
    setBusy("");
  };

  return (
    <div className="mt-6">
      {error ? <p role="alert" className="mb-3 text-sm font-medium text-[#ed4245]">{error}</p> : null}
      <form onSubmit={submit} className="grid gap-3 rounded-xl border border-white/10 bg-white/[0.02] p-4 md:grid-cols-4">
        <select aria-label="Slug" value={form.slug} onChange={(event) => setForm({ ...form, slug: event.target.value })} className={select}>
          <option value="">Pick a claimed slug</option>
          {(slugs ?? []).map((item) => (
            <option key={item.slug} value={item.slug}>
              {item.slug} ({item.owner ?? item.ownerId})
            </option>
          ))}
        </select>
        <select aria-label="Action" value={form.action} onChange={(event) => setForm({ ...form, action: event.target.value })} className={select}>
          <option value="release_slug">Release</option>
          <option value="transfer_slug">Transfer</option>
        </select>
        {form.action === "transfer_slug" ? (
          <input aria-label="New owner user id" value={form.toUserId} onChange={(event) => setForm({ ...form, toUserId: event.target.value })} placeholder="New owner user id" maxLength={64} className={field} />
        ) : (
          <span />
        )}
        <input aria-label="Reason" value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} placeholder="Reason (kept in the audit log)" maxLength={1000} className={field} />
        <button type="submit" disabled={Boolean(busy) || !form.slug || form.reason.trim().length < 3} className={`${button} ${look.hover} ${look.focus} md:col-span-4 md:justify-self-start`}>
          {busy ? "Working..." : form.action === "release_slug" ? "Release slug" : "Transfer slug"}
        </button>
      </form>
      <p className="mt-3 text-xs text-white/40">
        A slug with an open, in review or approved submission cannot be changed. A slug used by a published theme can only be transferred. Every change is written to the audit log.
      </p>
      {slugs === null && !error ? <TableSkeleton rows={3} /> : null}
      {slugs?.length === 0 ? <Empty text="No slugs are claimed by theme authors yet." /> : null}
    </div>
  );
}

function Toolbar({ children }) {
  return <div className="mt-4 flex flex-col gap-2 rounded-2xl border border-white/10 bg-[#0d0d0f] p-3 sm:flex-row sm:flex-wrap sm:items-center">{children}</div>;
}

function Search({ value, onChange, placeholder, look }) {
  return (
    <label className="min-w-0 flex-1 sm:min-w-[220px]">
      <span className="sr-only">{placeholder}</span>
      <input type="search" value={value} maxLength={80} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className={`${field} ${look.ring} py-1.5 text-xs`} />
    </label>
  );
}

function Choice({ label, value, onChange, options, look }) {
  return (
    <label className="flex items-center gap-2 text-[11px] font-semibold text-white/40">
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value)} className={`${select} focus-visible:ring-2 ${look.focus}`}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export default function ThemeAdmin({ brand = "quickshop", previewBase = "" }) {
  const look = BRANDS[brand] ?? BRANDS.quickshop;
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("submissions");
  const [selected, setSelected] = useState(null);
  const [version, setVersion] = useState(0);
  const [loadedAt, setLoadedAt] = useState(null);
  const [subFilter, setSubFilter] = useState({ query: "", status: "open", sort: "newest", page: 1 });
  const [themeFilter, setThemeFilter] = useState({ query: "", status: "all", premium: "all", visibility: "all", sort: "name", page: 1 });
  const [pending, setPending] = useState(null);
  const [pendingBusy, setPendingBusy] = useState(false);
  const load = useCallback(() => {
    setLoading(true);
    setVersion((value) => value + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    call("/api/admin/themes")
      .then((result) => {
        if (!cancelled) {
          setData(result);
          setError("");
          setLoadedAt(new Date());
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [version]);

  const submissions = useMemo(() => data?.submissions ?? [], [data]);
  const themes = useMemo(() => data?.themes ?? [], [data]);
  const reviewCounts = useMemo(() => countByStatus(submissions), [submissions]);
  const openCount = OPEN_REVIEW_STATUSES.reduce((sum, key) => sum + (reviewCounts[key] ?? 0), 0);

  const subView = useMemo(
    () => paginate(sortAdminSubmissions(filterAdminSubmissions(submissions, subFilter), subFilter.sort), subFilter.page),
    [submissions, subFilter]
  );
  const themeView = useMemo(() => paginate(sortAdminThemes(filterAdminThemes(themes, themeFilter), themeFilter.sort), themeFilter.page), [themes, themeFilter]);

  const updateSub = (patch) => setSubFilter((current) => ({ ...current, page: 1, ...patch }));
  const updateTheme = (patch) => setThemeFilter((current) => ({ ...current, page: 1, ...patch }));
  const subFiltered = subFilter.query || subFilter.status !== "open";
  const themeFiltered = themeFilter.query || themeFilter.status !== "all" || themeFilter.premium !== "all" || themeFilter.visibility !== "all";

  const runPending = async () => {
    if (!pending) return;
    setPendingBusy(true);
    await pending.run();
    setPendingBusy(false);
    setPending(null);
  };

  const statusOptions = [
    { value: "open", label: `Needs action (${openCount})` },
    { value: "all", label: `All (${submissions.length})` },
    ...Object.keys(REVIEW_LABELS).map((key) => ({ value: key, label: `${REVIEW_LABELS[key]} (${reviewCounts[key] ?? 0})` })),
  ];

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className={`font-mono text-xs tracking-[0.3em] ${look.accent}`}>{look.label}</p>
          <h1 className="mt-2 text-2xl font-black text-white">{brand === "quickpay" ? "Quickshop themes" : "Themes"}</h1>
          {data?.admin ? (
            <p className="mt-1 text-xs font-medium text-white/35">
              Signed in as {data.admin.name ?? "admin"} ({data.admin.source === "env" ? "bootstrap allowlist" : "themes_admin role"}). Every action is logged with your account.
            </p>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          {loadedAt ? (
            <span className="hidden text-[11px] text-white/30 sm:inline" aria-live="polite">
              {loading ? "Refreshing..." : `Updated ${loadedAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`}
            </span>
          ) : null}
          <a href="/admin" className={`${button} ${look.hover} ${look.focus}`}>
            Stats
          </a>
          <button onClick={load} disabled={loading} className={`${button} ${look.hover} ${look.focus}`}>
            {loading ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </header>
      <AppStatus look={look} />

      {error ? (
        <div role="alert" className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#ed4245]/30 bg-[#ed4245]/10 px-4 py-3">
          <p className="text-sm font-medium text-[#ed4245]">{error}</p>
          <button onClick={load} disabled={loading} className={`${button} ${look.hover} ${look.focus}`}>
            Try again
          </button>
        </div>
      ) : null}

      <div className="mt-8 flex gap-2" role="tablist" aria-label="Theme admin sections">
        {[
          ["submissions", "Submissions", openCount ? `${openCount} open` : `${submissions.length}`],
          ["themes", "Themes", `${themes.length}`],
          ["slugs", "Slugs", ""],
        ].map(([key, label, count]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`${button} ${look.hover} ${look.focus} ${tab === key ? look.active : ""}`}
          >
            {label} <span className="ml-1 text-white/40">{count}</span>
          </button>
        ))}
      </div>

      {!data && loading ? <TableSkeleton /> : null}

      {data && tab === "submissions" ? (
        <>
          <Toolbar>
            <Search value={subFilter.query} onChange={(query) => updateSub({ query })} placeholder="Search name, slug, author or repo" look={look} />
            <Choice label="Status" value={subFilter.status} onChange={(status) => updateSub({ status })} options={statusOptions} look={look} />
            <Choice label="Sort" value={subFilter.sort} onChange={(sort) => updateSub({ sort })} options={ADMIN_SUBMISSION_SORTS} look={look} />
          </Toolbar>
          <div className="mt-3 max-h-[70vh] overflow-auto rounded-2xl border border-white/10">
            <table className="w-full min-w-[1100px] text-left text-xs">
              <thead className="font-mono text-[10px] tracking-[0.2em] text-white/35">
                <tr>
                  <th className={th}>THEME</th>
                  <th className={th}>AUTHOR</th>
                  <th className={th}>REPO</th>
                  <th className={th}>PR</th>
                  <th className={th}>VALIDATION</th>
                  <th className={th}>REVIEW</th>
                  <th className={th}>PR STATE</th>
                  <th className={th}>MERGE</th>
                  <th className={th}>SUBMITTED</th>
                  <th className={th}>ERROR</th>
                  <th className={th}>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {subView.items.map((item) => (
                  <tr key={item.id} className={selected === item.id ? "bg-white/[0.04]" : "transition-colors duration-150 hover:bg-white/[0.02]"}>
                    <td className={td}>
                      <p className="font-semibold text-white">{item.name}</p>
                      <p className="font-mono text-[11px] text-white/30">
                        {item.slug} {item.version}
                      </p>
                    </td>
                    <td className={`${td} text-white/60`}>
                      {item.author.discordUsername || item.author.name || item.author.id}
                      {item.githubLogin ? <span className="block text-white/30">GitHub {item.githubLogin}</span> : null}
                    </td>
                    <td className={`${td} font-mono text-white/40`}>{item.repo ?? "-"}</td>
                    <td className={td}>
                      {item.prUrl ? (
                        <a href={item.prUrl} target="_blank" rel="noopener noreferrer" className="rounded font-semibold text-white/70 underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-white/40">
                          #{item.prNumber}
                        </a>
                      ) : (
                        <span className="text-white/30">-</span>
                      )}
                    </td>
                    <td className={`${td} text-white/50`}>
                      {item.validation.ok ? <span className="text-emerald-400/80">Passed</span> : "Not validated"}
                      {item.validation.warnings.length ? <span className="block text-amber-400">{item.validation.warnings.length} warning(s)</span> : null}
                    </td>
                    <td className={td}>
                      <Badge status={item.status} label={REVIEW_LABELS[item.status]} />
                    </td>
                    <td className={`${td} text-white/50`}>{PR_LABELS[item.prState] ?? "-"}</td>
                    <td className={`${td} text-white/50`}>{item.prMergedAt ? `Merged ${when(item.prMergedAt)}` : "Not merged"}</td>
                    <td className={`${td} whitespace-nowrap text-white/40`}>{when(item.createdAt)}</td>
                    <td className={`${td} max-w-[200px] text-[#ed4245]`}>{item.lastError ?? ""}</td>
                    <td className={td}>
                      <button onClick={() => setSelected(selected === item.id ? null : item.id)} aria-expanded={selected === item.id} className={`${button} ${look.hover} ${look.focus} ${selected === item.id ? look.active : ""}`}>
                        {selected === item.id ? "Close" : "Open"}
                      </button>
                    </td>
                  </tr>
                ))}
                {!subView.items.length ? (
                  <tr>
                    <td colSpan={11}>
                      {submissions.length ? (
                        <Empty
                          text={subFilter.status === "open" && !subFilter.query ? "Nothing waits for review. Every submission is handled." : "No submissions match these filters."}
                          action={
                            subFiltered || subFilter.status === "open" ? (
                              <button onClick={() => updateSub({ query: "", status: "all" })} className={`${button} ${look.hover} ${look.focus}`}>
                                Show all submissions
                              </button>
                            ) : null
                          }
                        />
                      ) : (
                        <Empty text="No submissions yet. They appear here when authors submit themes from the editor." />
                      )}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
          <Pager view={subView} onPage={(page) => setSubFilter((current) => ({ ...current, page }))} look={look} noun="Submission" />
          {selected ? <SubmissionDetail key={selected} id={selected} look={look} previewBase={previewBase} onChanged={load} onClose={() => setSelected(null)} /> : null}
        </>
      ) : null}

      {data && tab === "themes" ? (
        <>
          <Toolbar>
            <Search value={themeFilter.query} onChange={(query) => updateTheme({ query })} placeholder="Search name, id, author or tag" look={look} />
            <Choice
              label="Status"
              value={themeFilter.status}
              onChange={(status) => updateTheme({ status })}
              options={[{ value: "all", label: "All" }, ...Object.entries(THEME_LABELS).map(([value, label]) => ({ value, label }))]}
              look={look}
            />
            <Choice
              label="Plan"
              value={themeFilter.premium}
              onChange={(premium) => updateTheme({ premium })}
              options={[
                { value: "all", label: "All" },
                { value: "free", label: "Free" },
                { value: "pro", label: "Pro only" },
              ]}
              look={look}
            />
            <Choice
              label="Visibility"
              value={themeFilter.visibility}
              onChange={(visibility) => updateTheme({ visibility })}
              options={[
                { value: "all", label: "All" },
                { value: "public", label: "Public" },
                { value: "unlisted", label: "Unlisted" },
                { value: "hidden", label: "Hidden" },
              ]}
              look={look}
            />
            <Choice label="Sort" value={themeFilter.sort} onChange={(sort) => updateTheme({ sort })} options={ADMIN_THEME_SORTS} look={look} />
          </Toolbar>
          <div className="mt-3 max-h-[75vh] overflow-auto rounded-2xl border border-white/10">
            <table className="w-full min-w-[1180px] text-left text-xs">
              <thead className="font-mono text-[10px] tracking-[0.2em] text-white/35">
                <tr>
                  <th className={th}>NAME</th>
                  <th className={th}>AUTHOR</th>
                  <th className={th}>VERSION</th>
                  <th className={th}>ADDED</th>
                  <th className={th}>STATUS</th>
                  <th className={`${th} text-right`}>SHOPS</th>
                  <th className={th}>PREMIUM</th>
                  <th className={th}>VISIBILITY</th>
                  <th className={th}>ACTIONS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {themeView.items.map((theme) => (
                  <ThemeRow
                    key={`${theme.id}:${theme.status}:${theme.visibility}:${theme.proOnly}:${theme.name}`}
                    theme={theme}
                    look={look}
                    onChanged={load}
                    onError={setError}
                    onConfirm={setPending}
                  />
                ))}
                {!themeView.items.length ? (
                  <tr>
                    <td colSpan={9}>
                      {themes.length ? (
                        <Empty
                          text="No themes match these filters."
                          action={
                            themeFiltered ? (
                              <button onClick={() => updateTheme({ query: "", status: "all", premium: "all", visibility: "all" })} className={`${button} ${look.hover} ${look.focus}`}>
                                Clear filters
                              </button>
                            ) : null
                          }
                        />
                      ) : (
                        <Empty text="No themes yet. Run a theme sync or publish an approved submission." />
                      )}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
          <Pager view={themeView} onPage={(page) => setThemeFilter((current) => ({ ...current, page }))} look={look} noun="Theme" />
        </>
      ) : null}

      {data && tab === "slugs" ? <SlugClaims look={look} /> : null}

      <p className="mt-10 text-xs font-medium text-white/25">
        Hidden and withdrawn themes keep working for shops that already use them; they are only removed from the catalogue. Premium is enforced on the server when a theme is chosen and when a storefront renders.
      </p>

      <Confirm request={pending} look={look} busy={pendingBusy} onConfirm={runPending} onCancel={() => !pendingBusy && setPending(null)} />
    </div>
  );
}
