"use client";

import { useState } from "react";

import { useT } from "@/components/i18n/I18nProvider";
import { msg } from "@/lib/i18n";
import { CheckIcon, StatusPill, WindowDots } from "@/components/home/ui";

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

export default function DevShowcase() {
  const t = useT();
  const [file, setFile] = useState(0);

  return (
    <div className="grid gap-4 lg:grid-cols-[1.25fr_0.75fr]">
      <div className="lp-frame flex min-w-0 flex-col overflow-hidden">
        <div className="flex items-center gap-4 border-b border-white/[0.07] px-4">
          <WindowDots />
          <div role="tablist" aria-label={t("Code examples")} className="-mb-px flex min-w-0 overflow-x-auto">
            {FILES.map((item, index) => (
              <button
                key={item.name}
                type="button"
                role="tab"
                aria-selected={index === file}
                onClick={() => setFile(index)}
                className={`shrink-0 border-b px-3 py-3 font-mono text-[12px] outline-none transition-colors focus-visible:bg-white/5 ${
                  index === file ? "border-[#b66dff] text-white" : "border-transparent text-white/40 hover:text-white/70"
                }`}
              >
                {item.name}
              </button>
            ))}
          </div>
        </div>
        <pre className="qp-scroll min-h-[380px] flex-1 overflow-x-auto p-5 font-mono text-[12.5px] leading-[1.7] text-white/75" tabIndex={0} aria-label={FILES[file].name}>
          <code className="table">
            <Highlighted code={FILES[file].code} />
          </code>
        </pre>
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        <div className="lp-panel p-5">
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-white/35">{t("Renders as")}</p>
          <div className="mt-4 rounded-xl border border-white/[0.06] bg-[#050507] p-5">
            <div className="h-2.5 w-28 rounded bg-white/10" />
            <div className="mt-2 h-2 w-40 rounded bg-white/[0.06]" />
            <span className="mt-4 inline-flex rounded-xl bg-[#611aa8] px-4 py-2.5 text-[13px] font-semibold text-white shadow-[0_8px_24px_-10px_rgba(139,61,255,0.9)]">Get Pro</span>
            <p className="mt-3 text-[11px] text-white/35">{t("Shadow DOM, so your CSS cannot break it. Style it with ::part(button).")}</p>
          </div>
        </div>

        <div className="lp-panel flex-1 p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-white/35">{t("Webhook events")}</p>
            <StatusPill tone="violet">HMAC-SHA256</StatusPill>
          </div>
          <ul className="mt-4 space-y-2.5">
            {EVENTS.map((event) => (
              <li key={event.name} className="flex items-start gap-2.5">
                <CheckIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#c99bff]" />
                <span className="min-w-0">
                  <span className="block font-mono text-[12px] text-white/85">{event.name}</span>
                  <span className="block text-[12px] text-white/40">{t(event.text)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
