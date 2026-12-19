"use client";

import { useState } from "react";
import Link from "next/link";

import { useT } from "@/components/i18n/I18nProvider";
import { msg } from "@/lib/i18n";
import { useSequence } from "@/components/home/hooks";
import { ArrowIcon, Spinner, StatusPill, WindowDots } from "@/components/home/ui";

const FILES = [
  {
    name: "index.html",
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

function Highlighted({ code }) {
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
    return (
      <span key={index} className="table-row">
        <span className="table-cell select-none pr-4 text-right text-white/20">{index + 1}</span>
        <span className="table-cell whitespace-pre">{parts.length ? parts : " "}</span>
      </span>
    );
  });
}

function time(t) {
  return t.date(new Date(), { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export default function DevShowcase() {
  const t = useT();
  const run = useSequence();
  const [file, setFile] = useState(0);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState([]);

  const send = (event) => {
    setBusy(true);
    run([
      [event === "test" ? 300 : 1100, () => {
        setBusy(false);
        setLog((items) => [{ id: Date.now(), event, at: time(t) }, ...items].slice(0, 4));
      }],
    ]);
  };

  return (
    <div>
      <div className="grid gap-5 lg:grid-cols-[1.3fr_0.7fr]">
        <div className="lp-frame lp-reveal flex min-w-0 flex-col overflow-hidden">
          <div className="flex items-center gap-4 border-b border-white/[0.07] bg-white/[0.015] px-4">
            <WindowDots />
            <div role="tablist" aria-label={t("Code examples")} className="-mb-px flex min-w-0 overflow-x-auto [scrollbar-width:none]">
              {FILES.map((item, index) => (
                <button
                  key={item.name}
                  type="button"
                  role="tab"
                  aria-selected={index === file}
                  onClick={() => setFile(index)}
                  className={`shrink-0 border-b-2 px-3 py-3 font-mono text-[12px] outline-none transition-colors focus-visible:bg-white/5 ${
                    index === file ? "border-[#b66dff] text-white" : "border-transparent text-white/40 hover:text-white/70"
                  }`}
                >
                  {item.name}
                </button>
              ))}
            </div>
          </div>
          <pre
            key={file}
            className="lp-pop-in qp-scroll min-h-[420px] flex-1 overflow-x-auto p-5 font-mono text-[12.5px] leading-[1.75] text-white/75 sm:p-6"
            tabIndex={0}
            aria-label={FILES[file].name}
          >
            <code className="table">
              <Highlighted code={FILES[file].code} />
            </code>
          </pre>
          <div className="flex items-center justify-between border-t border-white/[0.06] px-4 py-2 font-mono text-[10.5px] text-white/35">
            <span>{FILES[file].name}</span>
            <span>{t("No SDK to install")}</span>
          </div>
        </div>

        <div className="lp-reveal flex min-w-0 flex-col gap-5">
          <div className="lp-panel overflow-hidden">
            <p className="border-b border-white/[0.06] px-5 py-3 font-mono text-[11px] uppercase tracking-[0.2em] text-white/35">{t("Renders as")}</p>
            <div className="flex flex-col items-start bg-[#050507] p-5">
              <div className="h-2.5 w-28 rounded bg-white/10" />
              <div className="mt-2 h-2 w-40 rounded bg-white/[0.06]" />
              <button
                type="button"
                onClick={() => send("payment.completed")}
                disabled={busy}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#611aa8] px-4 py-2.5 text-[13px] font-semibold text-white shadow-[0_8px_24px_-10px_rgba(139,61,255,0.9)] outline-none transition-colors hover:bg-[#7a2bcc] focus-visible:ring-2 focus-visible:ring-[#b66dff] disabled:cursor-default"
              >
                {busy && <Spinner className="h-3.5 w-3.5" />} Get Pro
              </button>
              <p className="mt-3 text-[11px] leading-relaxed text-white/35">{t("Shadow DOM, so your CSS cannot break it. Style it with ::part(button).")}</p>
            </div>
          </div>

          <div className="lp-panel flex flex-1 flex-col overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-3">
              <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-white/35">{t("Your backend")}</p>
              <StatusPill tone="violet">HMAC-SHA256</StatusPill>
            </div>
            <div className="min-h-[150px] flex-1 space-y-2 bg-[#050507] px-5 py-4 font-mono text-[11.5px]" aria-live="polite">
              {log.length === 0 ? (
                <p className="text-white/30">{t("Click Get Pro or send a test event.")}</p>
              ) : (
                log.map((entry) => (
                  <div key={entry.id} className="lp-pop-in">
                    <p className="text-white/35">
                      {entry.at} POST /api/quickpay
                    </p>
                    <p>
                      <span className="text-[#c99bff]">{entry.event}</span> <span className="text-white/30">sha256=9f2c…</span>{" "}
                      <span className="text-emerald-300">200</span>
                    </p>
                  </div>
                ))
              )}
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-white/[0.06] px-5 py-3">
              <button type="button" onClick={() => send("test")} disabled={busy} className="lp-btn lp-btn-ghost lp-btn-sm disabled:opacity-60">
                {t("Send test event")}
              </button>
              <Link href="/docs#payment-webhooks" className="lp-link text-[13px]">
                {t("Webhook docs")} <ArrowIcon />
              </Link>
            </div>
          </div>
        </div>
      </div>

      <div className="lp-reveal mt-10 grid gap-x-8 gap-y-3 border-t border-white/[0.06] pt-8 sm:grid-cols-2 lg:grid-cols-5">
        {EVENTS.map((event) => (
          <div key={event.name}>
            <p className="font-mono text-[12px] text-white/85">{event.name}</p>
            <p className="mt-0.5 text-[12px] text-white/40">{t(event.text)}</p>
          </div>
        ))}
      </div>

      <ul className="lp-reveal mt-10 flex flex-wrap gap-2">
        {BUILT_IN.map((item) => (
          <li key={item} className="rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1.5 text-[13px] font-medium text-white/65">
            {t(item)}
          </li>
        ))}
      </ul>
    </div>
  );
}
