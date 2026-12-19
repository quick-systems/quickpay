"use client";

import { useState } from "react";
import Link from "next/link";

import { useT } from "@/components/i18n/I18nProvider";
import { msg } from "@/lib/i18n";
import { useSequence } from "@/components/home/hooks";
import { ArrowIcon, CheckIcon, Spinner, StatusPill, WindowDots } from "@/components/home/ui";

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

// What a delivery looks like, as deliver-webhook.js sends it. Simulated in the browser: nothing is sent anywhere.
const SAMPLES = {
  "payment.completed": { summary: (t) => `${t("Pro license")} · ${t.money(24, "EUR")}`, signature: "9f2c41d8…e81a" },
  test: { summary: () => "This is a test event from quickpay.", signature: "4b7e09a2…1c3f" },
};

function Delivery({ delivery, t }) {
  if (!delivery) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-10 text-center">
        <span className="flex h-10 w-10 items-center justify-center rounded-full border border-dashed border-white/15 font-mono text-[11px] text-white/30">0</span>
        <p className="text-[13px] text-white/40">{t("Click Get Pro or send a test event.")}</p>
      </div>
    );
  }
  const sample = SAMPLES[delivery.event];
  const done = delivery.status === "delivered";
  return (
    <div key={delivery.id} className="lp-pop-in flex flex-1 flex-col gap-4 p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-[15px] font-semibold text-white">{delivery.event}</p>
          <p className="mt-1 truncate text-[12px] text-white/45">{sample.summary(t)}</p>
        </div>
        <StatusPill tone="gray">{t("Simulated")}</StatusPill>
      </div>

      <div className="flex items-center gap-3 font-mono text-[10.5px] uppercase tracking-[0.14em] text-white/40" aria-hidden="true">
        <span>quickpay</span>
        <span className="relative h-px flex-1 overflow-hidden bg-white/10">
          <span data-done={done} className="lp-wire absolute inset-y-0 left-0 w-full bg-gradient-to-r from-[#8b3dff] to-[#5ef0c6]" />
        </span>
        <span>{t("your server")}</span>
      </div>

      <dl className="space-y-2 rounded-xl border border-white/[0.06] bg-black/40 p-3.5 font-mono text-[11.5px] leading-relaxed">
        <div className="flex gap-3">
          <dt className="shrink-0 text-white/35">POST</dt>
          <dd className="truncate text-white/80">/api/quickpay</dd>
        </div>
        <div className="flex gap-3">
          <dt className="shrink-0 text-white/35">X-Quickpay-Signature</dt>
          <dd className="truncate text-[#c99bff]">sha256={sample.signature}</dd>
        </div>
      </dl>

      <p className={`flex items-center justify-between gap-3 text-[13px] font-semibold ${done ? "text-emerald-300" : "text-white/45"}`}>
        <span className="flex items-center gap-2">
          {done ? <CheckIcon className="h-4 w-4" /> : <Spinner className="h-3.5 w-3.5" />}
          {done ? t("200 OK · Delivered") : t("Sending")}
        </span>
        {done && <span className="font-mono text-[11px] font-normal text-white/35">{delivery.at}</span>}
      </p>
    </div>
  );
}

export default function DevShowcase() {
  const t = useT();
  const run = useSequence();
  const [file, setFile] = useState(0);
  // One delivery at a time: a new click replaces it, so nothing piles up or repeats.
  const [delivery, setDelivery] = useState(null);
  const busy = delivery?.status === "sending";

  const send = (event) => {
    if (busy) return;
    const id = (delivery?.id ?? 0) + 1;
    setDelivery({ id, event, status: "sending" });
    run([[event === "test" ? 500 : 1100, () => setDelivery({ id, event, status: "delivered", at: time(t) })]]);
  };

  return (
    <div>
      <div className="grid gap-5 lg:grid-cols-[1.25fr_0.75fr]">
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
                  className={`shrink-0 border-b-2 px-3 py-3 font-mono text-[12px] outline-none transition-colors focus-visible:bg-white/5 focus-visible:text-white ${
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
            className="lp-pop-in qp-scroll min-h-[420px] flex-1 overflow-x-auto p-5 font-mono text-[12.5px] leading-[1.75] text-white/75 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#b66dff]/60 sm:p-6 sm:text-[13px]"
            tabIndex={0}
            aria-label={FILES[file].name}
          >
            <code className="table">
              <Highlighted code={FILES[file].code} />
            </code>
          </pre>
          <div className="flex items-center justify-between border-t border-white/[0.06] px-4 py-2 font-mono text-[10.5px] text-white/35">
            <span>{FILES[file].name}</span>
            <span>{FILES[file].tech}</span>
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
                aria-disabled={busy}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#611aa8] px-4 py-2.5 text-[13px] font-semibold text-white shadow-[0_8px_24px_-10px_rgba(139,61,255,0.9)] outline-none transition-colors hover:bg-[#7a2bcc] focus-visible:ring-2 focus-visible:ring-[#b66dff] focus-visible:ring-offset-2 focus-visible:ring-offset-[#050507] aria-disabled:cursor-default"
              >
                Get Pro
              </button>
              <p className="mt-3 text-[12px] leading-relaxed text-white/40">{t("Shadow DOM, so your CSS cannot break it. Style it with ::part(button).")}</p>
            </div>
          </div>

          <div className="lp-panel flex flex-1 flex-col overflow-hidden">
            <p className="border-b border-white/[0.06] px-5 py-3 font-mono text-[11px] uppercase tracking-[0.2em] text-white/35">{t("Webhook delivery")}</p>
            <div className="flex min-h-[17rem] flex-1 flex-col bg-[#050507]" aria-live="polite">
              <Delivery delivery={delivery} t={t} />
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-white/[0.06] px-5 py-3">
              <button type="button" onClick={() => send("test")} aria-disabled={busy} className="lp-btn lp-btn-ghost lp-btn-sm aria-disabled:opacity-60">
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
