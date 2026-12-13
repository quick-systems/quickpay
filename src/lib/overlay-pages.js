import { normaliseLocale, htmlLang } from "@/lib/locales";
import { overlayLabels } from "@/lib/tip-i18n";

// Browser sources for OBS and similar tools: one self-contained page each, transparent around the card,
// polling a small JSON feed that the CDN answers for a few seconds at a time.

export const ALERT_POLL_MS = 5000;
export const GOAL_POLL_MS = 10000;

const RANGES = {
  latin:
    "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD",
  "latin-ext":
    "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF",
  cyrillic: "U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116",
};

const FONTS = Object.entries(RANGES)
  .flatMap(([subset, range]) => [
    `@font-face{font-family:"Geist";font-style:normal;font-weight:100 900;font-display:swap;src:url(/fonts/geist-${subset}.woff2) format("woff2");unicode-range:${range}}`,
    `@font-face{font-family:"Geist Mono";font-style:normal;font-weight:100 900;font-display:swap;src:url(/fonts/geist-mono-${subset}.woff2) format("woff2");unicode-range:${range}}`,
  ])
  .join("\n");

const BASE_CSS = `
${FONTS}
:root{--accent:#b66dff;--brand:#611aa8}
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:transparent!important;overflow:hidden}
body{min-height:100vh;font-family:"Geist",ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#fff;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;text-rendering:optimizeLegibility}
.card{position:relative;overflow:hidden;border:1px solid rgba(255,255,255,.1);border-radius:22px;background:rgba(13,13,15,.92);box-shadow:0 24px 64px rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.06)}
.card::before{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(120% 80% at 0% 0%,color-mix(in srgb,var(--accent) 22%,transparent),transparent 60%)}
.label{font-family:"Geist Mono",ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:13px;font-weight:600;letter-spacing:.25em;text-transform:uppercase;color:color-mix(in srgb,var(--accent) 70%,#fff)}
.notice{position:fixed;left:24px;bottom:24px;max-width:520px;padding:12px 16px;border-radius:14px;border:1px solid rgba(255,255,255,.12);background:rgba(13,13,15,.92);font-size:15px;line-height:1.45;color:rgba(255,255,255,.8)}
.notice[hidden]{display:none}
`;

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

// JSON placed inside a <script> must not be able to close it.
const scriptJson = (value) => JSON.stringify(value).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

export function overlayOptions(params) {
  const get = (key) => (typeof params?.get === "function" ? params.get(key) : null);
  const accent = String(get("accent") ?? "").replace(/^#/, "");
  const seconds = Number(get("duration"));
  return {
    locale: normaliseLocale(get("lang")),
    accent: /^[0-9a-f]{6}$/i.test(accent) ? `#${accent.toLowerCase()}` : "#b66dff",
    duration: Number.isInteger(seconds) && seconds >= 4 && seconds <= 30 ? seconds * 1000 : 8000,
    preview: get("preview") === "1",
    currency: /^[A-Z]{3}$/.test(String(get("currency") ?? "")) ? get("currency") : "EUR",
  };
}

function page({ title, locale, accent, css, body, script, config }) {
  return `<!doctype html>
<html lang="${escapeHtml(htmlLang(locale))}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="no-referrer">
<title>${escapeHtml(title)}</title>
<style>${BASE_CSS}:root{--accent:${accent}}${css}</style>
</head>
<body>
${body}
<p class="notice" id="notice" role="status" hidden></p>
<script>window.QP_OVERLAY=${scriptJson(config)};</script>
<script>${script}</script>
</body>
</html>`;
}

const SHARED_JS = `
const C = window.QP_OVERLAY;
const $ = (id) => document.getElementById(id);
const notice = (text) => { const n = $("notice"); if (!text) { n.hidden = true; return; } n.textContent = text; n.hidden = false; };
const money = (amount, currency) => {
  try { return new Intl.NumberFormat(C.lang, { style: "currency", currency }).format(amount); }
  catch { return Number(amount).toFixed(currency === "JPY" ? 0 : 2) + " " + currency; }
};
const REPLACED = "This overlay link was replaced or removed. Copy the new one from your quickpay dashboard.";
async function feed() {
  const response = await fetch(C.feed, { credentials: "omit" });
  if (response.status === 404) { notice(REPLACED); return null; }
  if (!response.ok) throw new Error("feed " + response.status);
  notice(null);
  return response.json();
}
`;

const ALERT_CSS = `
.stage{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:24px}
.card.alert{width:min(600px,100%);padding:26px 28px 30px;opacity:0;transform:translateY(28px) scale(.96);transition:opacity .45s ease,transform .6s cubic-bezier(.2,.9,.25,1.15)}
.card.alert.in{opacity:1;transform:none}
.card.alert.out{opacity:0;transform:translateY(-16px) scale(.98);transition:opacity .45s ease,transform .45s ease}
.alert .row{position:relative;display:flex;align-items:flex-start;justify-content:space-between;gap:18px;margin-top:12px}
.alert .name{min-width:0;font-size:36px;font-weight:800;line-height:1.1;letter-spacing:-.02em;overflow-wrap:anywhere}
.alert .amount{flex:0 0 auto;padding:8px 16px;border-radius:999px;background:linear-gradient(135deg,var(--brand),var(--accent));font-size:28px;font-weight:800;line-height:1.1;font-variant-numeric:tabular-nums;letter-spacing:-.01em;box-shadow:0 8px 24px color-mix(in srgb,var(--accent) 40%,transparent);transform:scale(.6);opacity:0;transition:transform .55s cubic-bezier(.2,1.4,.4,1) .18s,opacity .3s ease .18s}
.card.alert.in .amount{transform:none;opacity:1}
.alert .message{position:relative;margin:14px 0 0;font-size:21px;font-weight:500;line-height:1.42;color:rgba(255,255,255,.84);overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
.alert .message:empty{display:none}
.alert .sheen{position:absolute;inset:0;pointer-events:none;background:linear-gradient(110deg,transparent 30%,rgba(255,255,255,.09) 45%,transparent 60%);transform:translateX(-100%)}
.card.alert.in .sheen{animation:sheen 1.4s ease .35s 1 both}
.alert .timer{position:absolute;left:0;bottom:0;height:3px;width:100%;background:var(--accent);transform-origin:left;transform:scaleX(1)}
@keyframes sheen{to{transform:translateX(100%)}}
@media (prefers-reduced-motion:reduce){.card.alert,.card.alert.out,.alert .amount{transition:opacity .3s ease;transform:none}.card.alert.in .sheen{animation:none}}
`;

const ALERT_JS = `
${SHARED_JS}
const seen = new Set();
const queue = [];
let primed = false;
let playing = false;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function play(tip) {
  const card = $("alert");
  $("name").textContent = tip.name || C.labels.anonymous;
  $("amount").textContent = money(tip.amount, tip.currency);
  $("message").textContent = tip.message || "";
  const timer = $("timer");
  timer.style.transition = "none";
  timer.style.transform = "scaleX(1)";
  card.classList.remove("out");
  card.hidden = false;
  void card.offsetWidth;
  card.classList.add("in");
  requestAnimationFrame(() => { timer.style.transition = "transform " + C.duration + "ms linear"; timer.style.transform = "scaleX(0)"; });
  await wait(C.duration);
  card.classList.add("out");
  card.classList.remove("in");
  await wait(600);
  card.hidden = true;
}
async function drain() {
  if (playing) return;
  playing = true;
  while (queue.length) { await play(queue.shift()); await wait(500); }
  playing = false;
}
function take(tips) {
  for (const tip of tips.slice().reverse()) {
    if (seen.has(tip.id)) continue;
    seen.add(tip.id);
    if ((primed || tip.test) && queue.length < 25) queue.push(tip);
  }
  primed = true;
  drain();
}
async function poll() {
  let delay = C.poll;
  try {
    const data = await feed();
    if (data && Array.isArray(data.tips)) take(data.tips);
    if (!data) delay = 60000;
  } catch { delay = C.poll * 2; }
  setTimeout(poll, delay);
}
if (C.preview) {
  const sample = { id: "preview", name: C.sample.name, amount: C.sample.amount, currency: C.sample.currency, message: C.sample.message };
  const loop = async () => { await play(sample); setTimeout(loop, 1200); };
  loop();
} else poll();
`;

export function alertOverlayPage({ token, options }) {
  const labels = overlayLabels(options.locale);
  return page({
    title: "quickpay tip alerts",
    locale: options.locale,
    accent: options.accent,
    css: ALERT_CSS,
    body: `<main class="stage">
  <section class="card alert" id="alert" hidden aria-live="polite">
    <span class="sheen" aria-hidden="true"></span>
    <p class="label" style="position:relative;margin:0">${escapeHtml(labels.newTip)}</p>
    <div class="row"><span class="name" id="name"></span><span class="amount" id="amount"></span></div>
    <p class="message" id="message"></p>
    <span class="timer" id="timer" aria-hidden="true"></span>
  </section>
</main>`,
    script: ALERT_JS,
    config: {
      feed: `/api/overlay/alerts/${token}`,
      poll: ALERT_POLL_MS,
      duration: options.duration,
      preview: options.preview,
      lang: options.locale,
      labels,
      sample: { name: "Alex", amount: 25, currency: options.currency ?? "EUR", message: "Love the stream, keep it up!" },
    },
  });
}

const GOAL_CSS = `
.stage{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:16px}
.card.goal{width:100%;max-width:1400px;padding:20px 24px 22px;opacity:0;transform:translateY(8px);transition:opacity .5s ease,transform .5s ease}
.card.goal.ready{opacity:1;transform:none}
.goal .head{position:relative;display:flex;align-items:baseline;justify-content:space-between;gap:16px}
.goal .title{min-width:0;font-size:26px;font-weight:800;letter-spacing:-.015em;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.goal .sums{flex:0 0 auto;font-size:22px;font-weight:700;font-variant-numeric:tabular-nums;color:rgba(255,255,255,.9)}
.goal .track{position:relative;height:18px;margin-top:14px;border-radius:999px;background:rgba(255,255,255,.08);overflow:hidden}
.goal .fill{position:absolute;inset:0 auto 0 0;width:0;border-radius:inherit;background:linear-gradient(90deg,var(--brand),var(--accent));box-shadow:0 0 24px color-mix(in srgb,var(--accent) 55%,transparent);transition:width 1.4s cubic-bezier(.2,.8,.2,1)}
.goal .fill::after{content:"";position:absolute;inset:0;background:linear-gradient(110deg,transparent 35%,rgba(255,255,255,.35) 50%,transparent 65%);transform:translateX(-100%);animation:glint 3.2s ease-in-out infinite}
.goal .foot{position:relative;display:flex;align-items:center;justify-content:space-between;gap:16px;margin-top:10px;font-size:16px;font-weight:600;color:rgba(255,255,255,.65)}
.goal .percent{font-variant-numeric:tabular-nums;color:#fff}
.goal.reached .fill{background:linear-gradient(90deg,#1a9d7a,#2dd4a7)}
.goal .badge{display:none;padding:3px 10px;border-radius:999px;border:1px solid rgba(45,212,167,.4);color:#6ee7c8;font-size:12px;font-weight:700}
.goal.reached .badge{display:inline-block}
@keyframes glint{0%,55%{transform:translateX(-100%)}100%{transform:translateX(100%)}}
@media (prefers-reduced-motion:reduce){.goal .fill{transition:none}.goal .fill::after{animation:none}}
`;

const GOAL_JS = `
${SHARED_JS}
let shown = null;
function dateText(iso) {
  try { return new Intl.DateTimeFormat(C.lang, { day: "numeric", month: "short", year: "numeric" }).format(new Date(iso)); }
  catch { return iso.slice(0, 10); }
}
function fill(text, vars) { return text.replace(/\\{(\\w+)\\}/g, (m, k) => (vars[k] === undefined ? m : vars[k])); }
function countTo(node, from, to, currency) {
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / 1400);
    const eased = 1 - Math.pow(1 - t, 3);
    node.dataset.value = String(from + (to - from) * eased);
    render();
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
let goal = null;
function render() {
  if (!goal) return;
  const raised = Number($("sums").dataset.value ?? goal.raised);
  $("title").textContent = goal.title;
  $("sums").textContent = fill(C.labels.goalOf, { raised: money(raised, goal.currency), target: money(goal.target, goal.currency) });
  $("percent").textContent = Math.floor(goal.percent) + "%";
  $("fill").style.width = Math.min(100, goal.percent) + "%";
  $("when").textContent = goal.ended ? C.labels.goalEnded : goal.deadline ? fill(C.labels.goalEnds, { date: dateText(goal.deadline) }) : "";
  $("card").classList.toggle("reached", goal.reached);
  $("card").classList.add("ready");
}
function show(next) {
  const from = shown ? shown.raised : next.raised;
  goal = next;
  if (!shown || from === next.raised) $("sums").dataset.value = String(next.raised);
  else countTo($("sums"), from, next.raised, next.currency);
  shown = next;
  render();
}
async function poll() {
  let delay = C.poll;
  try {
    const data = await feed();
    if (data && data.goal) show(data.goal);
    if (!data) delay = 60000;
  } catch { delay = C.poll * 2; }
  setTimeout(poll, delay);
}
if (C.preview && C.sample) show(C.sample);
else poll();
`;

export function goalOverlayPage({ token, options, sample = null }) {
  const labels = overlayLabels(options.locale);
  return page({
    title: "quickpay goal",
    locale: options.locale,
    accent: options.accent,
    css: GOAL_CSS,
    body: `<main class="stage">
  <section class="card goal" id="card" aria-live="polite">
    <div class="head"><span class="title" id="title"></span><span class="sums" id="sums"></span></div>
    <div class="track" aria-hidden="true"><span class="fill" id="fill"></span></div>
    <div class="foot"><span><span class="percent" id="percent"></span> <span class="badge">${escapeHtml(labels.goalReached)}</span></span><span id="when"></span></div>
  </section>
</main>`,
    script: GOAL_JS,
    config: { feed: `/api/overlay/goal/${token}`, poll: GOAL_POLL_MS, preview: options.preview, lang: options.locale, labels, sample },
  });
}

export const OVERLAY_HEADERS = Object.freeze({
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "public, max-age=0, must-revalidate",
  "CDN-Cache-Control": "public, max-age=300",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
});

export function feedHeaders(seconds) {
  return {
    "Cache-Control": "public, max-age=0, must-revalidate",
    "CDN-Cache-Control": `public, max-age=${seconds}`,
    "X-Robots-Tag": "noindex, nofollow",
    "Referrer-Policy": "no-referrer",
  };
}
