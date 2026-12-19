"use client";

import { useState } from "react";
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
  { name: "payment.completed", text: msg("A payment succeeded") },
  { name: "payment.refunded", text: msg("Fully refunded, from quickpay or Stripe") },
  { name: "payment.disputed", text: msg("The buyer opened a dispute") },
  { name: "payment.dispute_closed", text: msg("The dispute closed") },
  { name: "test", text: msg("Sent from the dashboard") },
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

function StepDetail({ index, run, t }) {
  const test = run.event === "test";
  if (index === 0) {
    return test ? t("Test event from your website's Webhook tab") : `${t("Pro license")} · ${t.money(24, "EUR")}`;
  }
  if (index === 1) {
    return (
      <span className="font-mono">
        POST /api/quickpay
        <br />
        <span className="text-white/35">X-Quickpay-Signature</span> sha256={test ? "4b7e09a2…1c3f" : "9f2c41d8…e81a"}
      </span>
    );
  }
  if (index === 2) return <span className="font-mono">HMAC-SHA256 · timingSafeEqual</span>;
  return test ? t("Logged, nothing to fulfil") : <span className="font-mono">unlock(data) · 200 OK</span>;
}

function Pipeline({ run, t }) {
  const step = run?.step ?? -1;
  return (
    <ol className="relative" style={{ "--fill": run ? Math.min(1, step / (STEPS.length - 1)) : 0 }}>
      <span className="lp-pipe" aria-hidden="true">
        <span className="lp-pipe-fill" />
      </span>
      {STEPS.map((item, index) => {
        const state = !run || index > step ? "idle" : index === step && step < STEPS.length ? (run.done ? "done" : "active") : "done";
        return (
          <li key={item.title} data-state={state} className="lp-pipe-step relative flex gap-4 pb-5 last:pb-0">
            <span className="lp-pipe-dot relative z-10 mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full">
              {state === "done" ? <CheckIcon className="h-3 w-3" /> : state === "active" ? <Spinner className="h-3 w-3" /> : <span className="font-mono text-[10px]">{index + 1}</span>}
            </span>
            <div className="min-w-0">
              <p className="text-[14px] font-semibold leading-6">{t(item.title)}</p>
              <p className="lp-pipe-detail mt-0.5 break-words text-[12px] leading-relaxed text-white/50">{run && index <= step ? <StepDetail index={index} run={run} t={t} /> : null}</p>
            </div>
          </li>
        );
      })}
    </ol>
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

  const start = (event) => {
    if (busy) return;
    const id = (run?.id ?? 0) + 1;
    setRun({ id, event, step: 0, done: false, follow: true });
    play([
      ...STEP_MS.slice(0, -1).map((ms, index) => [ms, () => setRun((current) => current && current.id === id && { ...current, step: index + 1 })]),
      [STEP_MS.at(-1), () => setRun((current) => current && current.id === id && { ...current, done: true, at: time(t) })],
    ]);
  };
  const pickFile = (index) => {
    setFile(index);
    setRun((current) => current && { ...current, follow: false });
  };

  return (
    <div>
      <div className="lp-reveal grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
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
          <p className="border-b border-white/[0.05] px-5 py-2 font-mono text-[11px] text-white/30">{FILES[activeFile].name}</p>
          <pre
            className="qp-scroll min-h-[260px] flex-1 overflow-x-auto py-5 font-mono lg:min-h-[400px] text-[12.5px] leading-[1.8] text-white/75 sm:text-[13px]"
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

        <div className="flex min-w-0 flex-col gap-5">
          <div className="lp-panel overflow-hidden">
            <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-3">
              <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-white/35">{t("Renders as")}</p>
              <span className="font-mono text-[11px] text-white/30">pixelforge.dev</span>
            </div>
            <div className="flex items-center justify-between gap-4 p-5">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white">{t("Pro license")}</p>
                <p className="text-[12px] text-white/45">{t.money(24, "EUR")}</p>
              </div>
              <button
                type="button"
                onClick={() => start("payment.completed")}
                aria-disabled={busy}
                className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#611aa8] px-4 py-2.5 text-[13px] font-semibold text-white shadow-[0_8px_24px_-10px_rgba(139,61,255,0.9)] transition-[background-color,transform] duration-200 hover:bg-[#7a2bcc] active:scale-[0.97] aria-disabled:cursor-default aria-disabled:opacity-70"
              >
                {busy ? <Spinner className="h-3.5 w-3.5" /> : <LockIcon />}
                Get Pro
              </button>
            </div>
          </div>

          <div className="lp-panel flex flex-1 flex-col overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-3">
              <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-white/35">{t("Webhook delivery")}</p>
              <StatusPill tone="gray">{t("Simulated")}</StatusPill>
            </div>
            <div className="flex-1 px-5 py-5" aria-live="polite">
              <Pipeline run={run} t={t} />
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-white/[0.06] px-5 py-3">
              <p className={`text-[12px] ${run?.done ? "text-emerald-300" : "text-white/40"}`}>
                {run?.done ? t("Simulated response: 200 OK · {time}", { time: run.at }) : busy ? t("Running in your browser") : t("Click Get Pro to run it.")}
              </p>
              <button type="button" onClick={() => start("test")} aria-disabled={busy} className="lp-link shrink-0 text-[13px] aria-disabled:opacity-50">
                {t("Send test event")}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="lp-reveal mt-12 grid gap-10 border-t border-white/[0.06] pt-10 lg:grid-cols-[1.4fr_1fr]">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-white/35">{t("Events your endpoint receives")}</p>
          <dl className="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2">
            {EVENTS.map((event) => (
              <div key={event.name}>
                <dt className="font-mono text-[12.5px] text-[#d9c2ff]">{event.name}</dt>
                <dd className="mt-0.5 text-[12.5px] text-white/45">{t(event.text)}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-white/35">{t("Built in, no code")}</p>
          <ul className="mt-4 flex flex-wrap gap-2">
            {BUILT_IN.map((item) => (
              <li key={item} className="rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1.5 text-[13px] font-medium text-white/65">
                {t(item)}
              </li>
            ))}
          </ul>
          <Link href="/docs#payment-webhooks" className="lp-link mt-6 inline-flex text-sm">
            {t("Webhook docs")} <ArrowIcon />
          </Link>
        </div>
      </div>
    </div>
  );
}
