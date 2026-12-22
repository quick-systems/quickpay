"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

import { useT } from "@/components/i18n/I18nProvider";
import { msg } from "@/lib/i18n";
import { useSequence } from "@/components/home/hooks";
import { ArrowIcon, CheckIcon, LockIcon, Spinner, StatusPill, WindowDots } from "@/components/home/ui";

const FILES = [
  {
    name: "index.html",
    tech: "Custom element",
    code: `<!-- Anywhere in your page -->
<quickpay-checkout-button
  website-id="web_18170..."
  checkout-button-id="btn_35e92..."
  label="Get Pro"
></quickpay-checkout-button>

<script src="https://quickpay.kotelek.dev/quickpay.v1.js"></script>`,
  },
  {
    name: "app/api/quickpay/route.js",
    tech: "HMAC-SHA256",
    code: `import crypto from "crypto";
import { signingSecret } from "./config"; // from your website's Webhook tab

export async function POST(req) {
  const raw = await req.text();
  const ts = req.headers.get("x-quickpay-timestamp");
  const sig = req.headers.get("x-quickpay-signature");
  const expected = "sha256=" + crypto
    .createHmac("sha256", signingSecret)
    .update(ts + "." + raw)
    .digest("hex");

  if (sig?.length !== expected.length ||
      !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected)))
    return new Response("bad signature", { status: 401 });

  const { event, data } = JSON.parse(raw);
  if (event === "payment.completed") await unlock(data);
  return new Response("ok");
}`,
  },
  {
    name: "payment.completed.json",
    tech: "application/json",
    code: `{
  "id": "evt_...",
  "event": "payment.completed",
  "created": 1758000000,
  "data": {
    "sale_id": "...",
    "website_id": "web_...",
    "button_id": "btn_...",
    "product": "Pro license",
    "amount": 24,
    "currency": "EUR",
    "customer_email": "buyer@example.com",
    "receipt_url": "https://pay.stripe.com/receipts/..."
  }
}`,
  },
];

const EVENTS = [
  { name: "payment.completed", text: msg("A payment succeeded"), tone: "bg-[#5ef0c6]" },
  { name: "payment.refunded", text: msg("Fully refunded, from quickpay or Stripe"), tone: "bg-[#f5c36b]" },
  { name: "payment.disputed", text: msg("The buyer opened a dispute"), tone: "bg-[#ff7a90]" },
  { name: "payment.dispute_closed", text: msg("The dispute closed"), tone: "bg-white/40" },
  { name: "test", text: msg("Sent from the dashboard"), tone: "bg-[#b66dff]" },
];

const BUILT_IN = [msg("Signed webhooks"), msg("Refunds"), msg("Sale notifications"), msg("Sales export"), msg("Invoices for buyers"), msg("Dispute holds")];

const TOKEN = /(<!--.*?-->|\/\/.*$|"(?:[^"\\]|\\.)*"|`[^`]*`|\b(?:import|from|export|async|function|const|await|return|if|new)\b|<\/?[\w-]+|\b\d+\b)/g;

function tokenClass(token) {
  if (token.startsWith("<!--") || token.startsWith("//")) return "text-white/30";
  if (token.startsWith('"') || token.startsWith("`")) return "text-[#a5e3c8]";
  if (token.startsWith("<")) return "text-[#c99bff]";
  if (/^\d/.test(token)) return "text-[#f5c36b]";
  return "text-[#8fb3ff]";
}

function Highlighted({ code, marked }) {
  return code.split("\n").map((line, index) => {
    const parts = [];
    let last = 0;
    for (const match of line.matchAll(TOKEN)) {
      if (match.index > last) parts.push(<span key={`${index}-${last}`}>{line.slice(last, match.index)}</span>);
      parts.push(
        <span key={`${index}-${match.index}`} className={tokenClass(match[0])}>
          {match[0]}
        </span>
      );
      last = match.index + match[0].length;
    }
    if (last < line.length) parts.push(<span key={`${index}-end`}>{line.slice(last)}</span>);
    const on = marked?.includes(index + 1);
    return (
      <span key={index} data-on={on || undefined} className="lp-code-line table-row">
        <span className="table-cell select-none pl-4 pr-5 text-right text-white/20">{index + 1}</span>
        <span className="table-cell whitespace-pre pr-6">{parts.length ? parts : " "}</span>
      </span>
    );
  });
}

function time(t) {
  return t.date(new Date(), { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

// One simulated run, step by step, as deliver-webhook.js and the route on the left would do it. Nothing leaves the
// browser. Each step also points the editor at the code doing the work.
const STEPS = [
  { title: msg("A payment succeeds"), file: 0, lines: [2, 3, 4, 5, 6] },
  { title: msg("quickpay sends a signed event"), file: 2, lines: [2, 3, 4] },
  { title: msg("Your server verifies the signature"), file: 1, lines: [6, 7, 8, 9, 10, 11, 13, 14, 15] },
  { title: msg("Your backend fulfils the order"), file: 1, lines: [17, 18, 19] },
];
const STEP_MS = [650, 900, 800, 700];

// What each step shows. Before a run it shows the usual values, dimmed, so the card keeps its height and nothing
// jumps when a run fills it in.
function StepDetail({ index, run, t }) {
  const test = run?.event === "test";
  if (index === 0) {
    return test ? t("Test event from your website's Webhook tab") : `${t("Pro license")} · ${t.money(24, "EUR")}`;
  }
  if (index === 1) {
    return (
      <span className="block space-y-0.5 font-mono text-[11.5px]">
        <span className="flex items-center gap-2">
          <span className="rounded bg-white/[0.07] px-1.5 py-px text-[10px] font-semibold tracking-wide text-white/60">POST</span>
          <span>/api/quickpay</span>
        </span>
        {/* The value wraps as one piece on narrow phones, never in the middle of the hash. */}
        <span className="flex flex-wrap gap-x-2">
          <span className="text-white/35">X-Quickpay-Signature</span>
          <span className="whitespace-nowrap">sha256={test ? "4b7e…1c3f" : "9f2c…e81a"}</span>
        </span>
      </span>
    );
  }
  if (index === 2) return <span className="font-mono text-[11.5px]">HMAC-SHA256 · timingSafeEqual</span>;
  return test ? t("Logged, nothing to fulfil") : <span className="font-mono text-[11.5px]">unlock(data) · 200 OK</span>;
}

function Pipeline({ run, t }) {
  const step = run?.step ?? -1;
  return (
    // Beside the editor the list fills the card's height, sharing the extra space between the steps.
    <ol className="lg:flex lg:h-full lg:flex-col">
      {STEPS.map((item, index) => {
        const reached = Boolean(run) && index <= step;
        const state = !reached ? "idle" : index === step && !run.done ? "active" : "done";
        // The link below this step's node lights up when the next step starts, with a glint while it runs.
        const link = run && step > index ? (step === index + 1 && !run.done ? "run" : "on") : "off";
        return (
          <li key={item.title} data-state={state} data-link={link} aria-current={state === "active" ? "step" : undefined} className="lp-flow-step lg:flex-1 lg:last:flex-none">
            <span className="lp-flow-node" aria-hidden="true">
              {state === "done" ? <CheckIcon className="h-3 w-3" /> : state === "active" ? <span className="lp-flow-core" /> : <span className="font-mono text-[10px]">{index + 1}</span>}
            </span>
            {index < STEPS.length - 1 && <span className="lp-flow-link" aria-hidden="true" />}
            <div className="min-w-0">
              <p className="lp-flow-title text-[14px] font-semibold leading-6">{t(item.title)}</p>
              <div className="lp-flow-detail mt-0.5 text-[12.5px] leading-relaxed">
                <StepDetail index={index} run={reached ? run : null} t={t} />
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

// Copies the file on screen. The label says when it worked; a browser that refuses the clipboard leaves it as is.
// Keyed by the file, so switching files starts it fresh.
function CopyButton({ text, t }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      return;
    }
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1600);
  };
  return (
    <button
      type="button"
      onClick={copy}
      className="-my-1 inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 font-mono text-[11px] text-white/45 outline-none transition-colors duration-150 hover:bg-white/[0.06] hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/60 active:bg-white/[0.1]"
    >
      {copied ? <CheckIcon className="h-3 w-3 text-[#5ef0c6]" /> : (
        <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <rect x="5" y="5" width="8.5" height="8.5" rx="1.5" />
          <path d="M10.5 5V3.5A1.5 1.5 0 0 0 9 2H3.5A1.5 1.5 0 0 0 2 3.5V9a1.5 1.5 0 0 0 1.5 1.5H5" />
        </svg>
      )}
      <span aria-live="polite">{copied ? t("Copied") : t("Copy")}</span>
    </button>
  );
}

export default function DevShowcase() {
  const t = useT();
  const play = useSequence();
  const [file, setFile] = useState(0);
  // The one run on screen: a new click replaces it, so nothing piles up or repeats.
  const [run, setRun] = useState(null);
  const busy = Boolean(run) && !run.done;
  const shown = run && !run.done && run.follow ? STEPS[run.step] : run?.done && run.follow ? STEPS[STEPS.length - 1] : null;
  const activeFile = shown ? shown.file : file;

  // The editor follows a run through the files only side by side (1024px and up). Stacked, it sits above the card,
  // so changing its file would push the card and the button just pressed down the screen.
  const start = (event) => {
    if (busy) return;
    const follow = window.matchMedia("(min-width: 1024px)").matches;
    const id = (run?.id ?? 0) + 1;
    setRun({ id, event, step: 0, done: false, follow });
    play([
      ...STEP_MS.slice(0, -1).map((ms, index) => [ms, () => setRun((current) => current && current.id === id && { ...current, step: index + 1 })]),
      [STEP_MS.at(-1), () => setRun((current) => current && current.id === id && { ...current, done: true, at: time(t) })],
    ]);
  };
  // The first time the delivery card is on screen it plays one run by itself. Once only, and not with reduced motion.
  const cardRef = useRef(null);
  const latest = useRef({ start, run });
  useEffect(() => {
    latest.current = { start, run };
  });
  useEffect(() => {
    const node = cardRef.current;
    if (!node || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        if (!latest.current.run) latest.current.start("payment.completed");
      },
      { threshold: 0.6 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const pickFile = (index) => {
    setFile(index);
    setRun((current) => current && { ...current, follow: false });
  };

  return (
    <div>
      <div className="lp-reveal grid gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
        <div className="lp-editor flex min-w-0 flex-col overflow-hidden">
          <div className="flex items-center gap-4 border-b border-white/[0.07] px-4">
            <WindowDots />
            <div role="tablist" aria-label={t("Code examples")} className="-mb-px flex min-w-0 overflow-x-auto [scrollbar-width:none]">
              {FILES.map((item, index) => (
                <button
                  key={item.name}
                  type="button"
                  role="tab"
                  aria-selected={index === activeFile}
                  onClick={() => pickFile(index)}
                  data-on={index === activeFile}
                  className="lp-editor-tab shrink-0 px-3 py-3 font-mono text-[12px]"
                >
                  {item.name.split("/").at(-1)}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 border-b border-white/[0.05] py-2 pl-5 pr-3">
            <p className="min-w-0 font-mono text-[11px] text-white/30 [overflow-wrap:anywhere]">{FILES[activeFile].name}</p>
            <CopyButton key={activeFile} text={FILES[activeFile].code} t={t} />
          </div>
          {/* From 1024px the editor sits beside the delivery card and follows a run through the files, so it keeps
              the height of the longest file (route.js, 20 lines): switching files never changes the row height. */}
          <pre
            className="qp-scroll min-h-[240px] flex-1 overflow-x-auto py-4 font-mono text-[12px] leading-[1.75] text-white/75 sm:py-5 sm:text-[13px] sm:leading-[1.8] lg:min-h-[calc(20*13px*1.8+2.5rem)]"
            tabIndex={0}
            aria-label={FILES[activeFile].name}
          >
            <code key={activeFile} className="lp-xfade table min-w-full" style={{ "--dy": "6px" }}>
              <Highlighted code={FILES[activeFile].code} marked={shown?.lines} />
            </code>
          </pre>
          <div className="flex items-center justify-between border-t border-white/[0.06] px-5 py-2.5 font-mono text-[10.5px] text-white/35">
            <span>{FILES[activeFile].tech}</span>
            <span>{shown ? t("Step {step} of {steps}", { step: STEPS.indexOf(shown) + 1, steps: STEPS.length }) : t("Simulated run")}</span>
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-4 sm:gap-5">
          <div className="lp-panel overflow-hidden">
            <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-2.5 sm:px-5 sm:py-3">
              <p className="text-[13px] font-semibold text-white/60">{t("Renders as")}</p>
              <span className="font-mono text-[11px] text-white/30">pixelforge.dev</span>
            </div>
            <div className="flex items-center justify-between gap-4 px-4 py-4 sm:p-5">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white">{t("Pro license")}</p>
                <p className="text-[12px] text-white/45">{t.money(24, "EUR")}</p>
              </div>
              <button
                type="button"
                onClick={() => start("payment.completed")}
                aria-disabled={busy}
                className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#611aa8] px-4 py-2.5 text-[13px] font-semibold text-white shadow-[0_8px_24px_-10px_rgba(139,61,255,0.9)] outline-none transition-[background-color,transform] duration-200 hover:bg-[#7a2bcc] focus-visible:ring-2 focus-visible:ring-[#b66dff]/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b0a10] active:scale-[0.97] aria-disabled:cursor-default aria-disabled:opacity-70"
              >
                {busy ? <Spinner className="h-3.5 w-3.5" /> : <LockIcon />}
                Get Pro
              </button>
            </div>
          </div>

          <div ref={cardRef} className="lp-panel flex flex-1 flex-col overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-2.5 sm:px-5 sm:py-3">
              <p className="text-[13px] font-semibold text-white/60">{t("Webhook delivery")}</p>
              <StatusPill tone="gray">{t("Simulated")}</StatusPill>
            </div>
            <div className="flex-1 px-4 py-4 sm:px-5 sm:py-5">
              <Pipeline run={run} t={t} />
            </div>
            {/* The footer keeps one row with a reserved height: a longer status (the one at the end of a run, longer
                still in Polish) wraps inside its own column instead of pushing the button to a new line and moving
                everything below the card. Below 400px the column would be too narrow, so status and button take a
                row each from the start. */}
            <div className="grid min-h-[4.75rem] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2.5 border-t border-white/[0.06] px-4 py-3 max-[399px]:grid-cols-1 sm:px-5">
              {/* Only this line is announced: one short status per run, not the whole list at every step. */}
              <p aria-live="polite" className={`flex min-w-0 items-center gap-2 text-[12px] leading-snug transition-colors duration-300 max-[399px]:min-h-[2lh] ${run?.done ? "text-emerald-300" : "text-white/45"}`}>
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full transition-colors duration-300 ${run?.done ? "bg-emerald-300" : busy ? "bg-[#b66dff]" : "bg-white/25"}`} aria-hidden="true" />
                <span key={run?.done ? `done-${run.id}` : busy ? "busy" : "idle"} className="lp-xfade min-w-0" style={{ "--dy": "3px" }}>
                  {run?.done ? t("Simulated response: 200 OK · {time}", { time: run.at }) : busy ? t("Running in your browser") : t("Click Get Pro to run it.")}
                </span>
              </p>
              <button
                type="button"
                onClick={() => start("test")}
                aria-disabled={busy}
                className="inline-flex min-h-9 shrink-0 items-center justify-self-end rounded-full border border-white/10 bg-white/[0.04] px-3.5 text-[12.5px] font-medium text-[#e3cfff] transition-colors hover:border-white/20 hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b66dff]/60 aria-disabled:opacity-50"
              >
                {t("Send test event")}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="lp-reveal mt-10 grid gap-8 sm:mt-12 lg:grid-cols-[1.3fr_1fr] lg:gap-10">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-white/60">{t("Events your endpoint receives")}</p>
          <dl data-reveal-stagger="up" className="lp-panel mt-4 divide-y divide-white/[0.06] overflow-hidden">
            {EVENTS.map((event) => (
              <div key={event.name} className="grid gap-0.5 px-4 py-3 sm:grid-cols-[minmax(0,13.5rem)_minmax(0,1fr)] sm:items-baseline sm:gap-4">
                <dt className="flex min-w-0 items-center gap-2.5 font-mono text-[12.5px] text-[#e3cfff]">
                  <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${event.tone}`} aria-hidden="true" />
                  <span className="break-all">{event.name}</span>
                </dt>
                <dd className="pl-4 text-[13px] leading-snug text-white/50 sm:pl-0">{t(event.text)}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-white/60">{t("Built in, no code")}</p>
          <ul data-reveal-stagger="up" className="mt-4 grid grid-cols-2 gap-2">
            {BUILT_IN.map((item) => (
              <li key={item} className="flex items-center gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2.5 text-[13px] font-medium leading-snug text-white/70">
                <CheckIcon className="h-3.5 w-3.5 shrink-0 text-[#c99bff]" />
                <span className="min-w-0">{t(item)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-6 flex flex-wrap gap-x-6 gap-y-3">
            <Link href="/docs#payment-webhooks" className="lp-link text-sm">
              {t("Webhook docs")} <ArrowIcon />
            </Link>
            <Link href="/webhooks" className="lp-link text-sm">
              {t("How quickpay webhooks work")} <ArrowIcon />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
