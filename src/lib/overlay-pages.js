import { createHash } from "node:crypto";

import { normaliseLocale, htmlLang } from "@/lib/locales";
import { overlayLabels } from "@/lib/tip-i18n";
import { SOUNDS, playSound } from "@/lib/overlay-sound";
import { PRESET_ACCENTS } from "@/lib/overlay-settings";

// Browser sources for OBS and similar tools: one self-contained page each, transparent around the card,
// polling a small JSON feed that the CDN answers for a few seconds at a time.

export const ALERT_POLL_MS = 5000;
export const GOAL_POLL_MS = 10000;
export const SUPPORTERS_POLL_MS = 10000;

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
:root{--accent:#b66dff;--brand:#611aa8;--card:rgba(13,13,15,.92);--text:#fff}
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:transparent!important;overflow:hidden}
body{min-height:100vh;font-family:"Geist",ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:var(--text);-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;text-rendering:optimizeLegibility}
.card{position:relative;overflow:hidden;border:1px solid rgba(255,255,255,.1);border-radius:22px;background:var(--card);box-shadow:0 24px 64px rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.06)}
.card::before{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(120% 80% at 0% 0%,color-mix(in srgb,var(--accent) 22%,transparent),transparent 60%)}
.label{font-family:"Geist Mono",ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:13px;font-weight:600;letter-spacing:.25em;text-transform:uppercase;color:color-mix(in srgb,var(--accent) 70%,var(--text))}
.notice{position:fixed;left:24px;bottom:24px;max-width:520px;padding:12px 16px;border-radius:14px;border:1px solid rgba(255,255,255,.12);background:rgba(13,13,15,.92);font-size:15px;line-height:1.45;color:rgba(255,255,255,.8)}
.notice[hidden]{display:none}
`;

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

// JSON placed inside a <script> must not be able to close it. The config sits in a JSON data block, which the
// browser never runs, so the one script on each page is the same text for every seller and the Content Security
// Policy can allow exactly that script by its hash.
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
<script type="application/json" id="qp-config">${scriptJson(config)}</script>
<script>${script}</script>
</body>
</html>`;
}

const SHARED_JS = `
const C = JSON.parse(document.getElementById("qp-config").textContent);
const $ = (id) => document.getElementById(id);
const PRESETS = ${JSON.stringify(PRESET_ACCENTS)};
const HEX = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i;
const rootStyle = document.documentElement.style;
// Colors come from the feed (checked on the server) or, in the dashboard preview, from the dashboard page itself.
function applyColors(look) {
  if (!look) return;
  if (HEX.test(look.accent || "") && look.accent.length === 7) {
    rootStyle.setProperty("--accent", look.accent);
    if (PRESETS.includes(look.accent.toLowerCase())) rootStyle.removeProperty("--brand");
    else rootStyle.setProperty("--brand", "color-mix(in srgb," + look.accent + " 55%,#000)");
  }
  if (HEX.test(look.background || "")) rootStyle.setProperty("--card", look.background);
  if (HEX.test(look.text || "") && look.text.length === 7) rootStyle.setProperty("--text", look.text);
}
// Only the dashboard (same origin) may drive a preview; any other sender is ignored.
function onPreview(handler) {
  if (!C.preview) return;
  window.addEventListener("message", (event) => {
    if (event.origin !== location.origin || !event.data || event.data.type !== "qp-overlay-preview") return;
    handler(event.data);
  });
}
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
.stage.pos-top{align-items:flex-start}.stage.pos-bottom{align-items:flex-end}
.stage.pos-top-left{align-items:flex-start;justify-content:flex-start}.stage.pos-top-right{align-items:flex-start;justify-content:flex-end}
.stage.pos-bottom-left{align-items:flex-end;justify-content:flex-start}.stage.pos-bottom-right{align-items:flex-end;justify-content:flex-end}
.stage.align-center .card.alert{text-align:center}.stage.align-center .alert .row{flex-direction:column;align-items:center}
.stage.align-right .card.alert{text-align:right}.stage.align-right .alert .row{flex-direction:row-reverse}
.card.alert{width:min(600px,100%);padding:26px 28px 30px;opacity:0;transform:translateY(28px) scale(.96);transition:opacity .45s ease,transform .6s cubic-bezier(.2,.9,.25,1.15)}
.card.alert.in{opacity:1;transform:none}
.card.alert.out{opacity:0;transform:translateY(-16px) scale(.98);transition:opacity .45s ease,transform .45s ease}
.alert .row{position:relative;display:flex;align-items:flex-start;justify-content:space-between;gap:18px;margin-top:12px}
.alert .name{min-width:0;font-size:36px;font-weight:800;line-height:1.1;letter-spacing:-.02em;overflow-wrap:anywhere}
.alert .amount{flex:0 0 auto;padding:8px 16px;border-radius:999px;background:linear-gradient(135deg,var(--brand),var(--accent));font-size:28px;font-weight:800;line-height:1.1;font-variant-numeric:tabular-nums;letter-spacing:-.01em;box-shadow:0 8px 24px color-mix(in srgb,var(--accent) 40%,transparent);transform:scale(.6);opacity:0;transition:transform .55s cubic-bezier(.2,1.4,.4,1) .18s,opacity .3s ease .18s}
.card.alert.in .amount{transform:none;opacity:1}
.alert .amount:empty{display:none}
.stage[class*="pos-top"] .card.alert{transform:translateY(-28px) scale(.96)}
.stage[class*="pos-top"] .card.alert.in{transform:none}
.alert .message{position:relative;margin:14px 0 0;font-size:21px;font-weight:500;line-height:1.42;color:color-mix(in srgb,var(--text) 84%,transparent);overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
.alert .message:empty{display:none}
.alert .sheen{position:absolute;inset:0;pointer-events:none;background:linear-gradient(110deg,transparent 30%,rgba(255,255,255,.09) 45%,transparent 60%);transform:translateX(-100%)}
.card.alert.in .sheen{animation:sheen 1.4s ease .35s 1 both}
.alert .timer{position:absolute;left:0;bottom:0;height:3px;width:100%;background:var(--accent);transform-origin:left;transform:scaleX(1)}
@keyframes sheen{to{transform:translateX(100%)}}
@media (prefers-reduced-motion:reduce){.card.alert,.card.alert.out,.alert .amount,.stage[class*="pos-top"] .card.alert{transition:opacity .3s ease;transform:none}.card.alert.in .sheen{animation:none}}
`;

const ALERT_JS = `
${SHARED_JS}
const SOUNDS = ${JSON.stringify(SOUNDS)};
const playSound = (${playSound.toString()});
const POSITIONS = ["center", "top", "bottom", "top-left", "top-right", "bottom-left", "bottom-right"];
const ALIGNS = ["left", "center", "right"];
const seen = new Set();
const queue = [];
let primed = false;
let playing = false;
let look = null;
let lookText = "null";
let audio = null;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function applyLook(next) {
  const text = JSON.stringify(next || null);
  if (text === lookText) return;
  lookText = text;
  look = next && typeof next === "object" ? next : null;
  if (!look) return;
  applyColors(look);
  const position = POSITIONS.includes(look.position) ? look.position : "center";
  const align = ALIGNS.includes(look.align) ? look.align : "left";
  $("stage").className = "stage pos-" + position + " align-" + align;
}
const duration = () => (look && Number.isInteger(look.duration) && look.duration >= 4 && look.duration <= 30 ? look.duration * 1000 : C.duration);
// The template is the seller's text with the supporter's values put in as plain text, never as HTML.
function lines(tip) {
  const name = typeof tip.name === "string" && tip.name ? tip.name : C.labels.anonymous;
  const amount = typeof tip.amount === "number" && tip.currency ? money(tip.amount, tip.currency) : "";
  const message = typeof tip.message === "string" ? tip.message : "";
  const template = look && typeof look.template === "string" ? look.template : "";
  if (!template) return { title: name, amount, message };
  const vars = { name, amount, message, product: typeof tip.product === "string" ? tip.product : "" };
  const title = template.replace(/\\{(name|amount|message|product)\\}/g, (match, key) => vars[key]).replace(/\\s+/g, " ").trim();
  return {
    title: title || name,
    amount: template.includes("{amount}") ? "" : amount,
    message: template.includes("{message}") ? "" : message,
  };
}
function sound() {
  if (C.preview || !look || look.sound !== true || !SOUNDS[look.soundName]) return;
  try {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    audio = audio || new Context();
    if (audio.state === "suspended") audio.resume();
    playSound(audio, SOUNDS[look.soundName], look.volume);
  } catch {}
}
async function play(tip) {
  const card = $("alert");
  const text = lines(tip);
  $("name").textContent = text.title;
  $("amount").textContent = text.amount;
  $("message").textContent = text.message;
  const timer = $("timer");
  const ms = duration();
  timer.style.transition = "none";
  timer.style.transform = "scaleX(1)";
  card.classList.remove("out");
  card.hidden = false;
  void card.offsetWidth;
  card.classList.add("in");
  sound();
  requestAnimationFrame(() => { timer.style.transition = "transform " + ms + "ms linear"; timer.style.transform = "scaleX(0)"; });
  await wait(ms);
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
    if (data && data.look !== undefined) applyLook(data.look);
    if (data && Array.isArray(data.tips)) take(data.tips);
    if (!data) delay = 60000;
  } catch { delay = C.poll * 2; }
  setTimeout(poll, delay);
}
if (C.preview) {
  let sample = { id: "preview", name: C.sample.name, amount: C.sample.amount, currency: C.sample.currency, message: C.sample.message, product: C.sample.product };
  onPreview((data) => {
    if (data.look !== undefined) applyLook(data.look);
    if (data.sample && typeof data.sample === "object") sample = { ...data.sample, id: "preview" };
  });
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
    body: `<main class="stage" id="stage">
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
      sample: { name: "Alex", amount: 25, currency: options.currency ?? "EUR", message: "Love the stream, keep it up!", product: "Tip jar" },
    },
  });
}

const GOAL_CSS = `
.stage{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:16px}
.card.goal{width:100%;max-width:1400px;padding:20px 24px 22px;opacity:0;transform:translateY(8px);transition:opacity .5s ease,transform .5s ease}
.card.goal.ready{opacity:1;transform:none}
.goal .head{position:relative;display:flex;align-items:baseline;justify-content:space-between;gap:16px}
.goal .title{min-width:0;font-size:26px;font-weight:800;letter-spacing:-.015em;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.goal .sums{flex:0 0 auto;font-size:22px;font-weight:700;font-variant-numeric:tabular-nums;color:color-mix(in srgb,var(--text) 90%,transparent)}
.goal .kicker{position:relative;margin:0 0 6px}
.goal .kicker:empty{display:none}
.goal .track{position:relative;height:18px;margin-top:14px;border-radius:999px;background:rgba(255,255,255,.08);overflow:hidden}
.goal .fill{position:absolute;inset:0 auto 0 0;width:0;border-radius:inherit;background:linear-gradient(90deg,var(--brand),var(--accent));box-shadow:0 0 24px color-mix(in srgb,var(--accent) 55%,transparent);transition:width 1.4s cubic-bezier(.2,.8,.2,1)}
.goal .fill::after{content:"";position:absolute;inset:0;background:linear-gradient(110deg,transparent 35%,rgba(255,255,255,.35) 50%,transparent 65%);transform:translateX(-100%);animation:glint 3.2s ease-in-out infinite}
.goal .foot{position:relative;display:flex;align-items:center;justify-content:space-between;gap:16px;margin-top:10px;font-size:16px;font-weight:600;color:color-mix(in srgb,var(--text) 65%,transparent)}
.goal .percent{font-variant-numeric:tabular-nums;color:var(--text)}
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
  $("kicker").textContent = typeof goal.label === "string" ? goal.label : "";
  if (goal.colors) applyColors(goal.colors);
  $("sums").textContent = fill(C.labels.goalOf, { raised: money(raised, goal.currency), target: money(goal.target, goal.currency) });
  $("percent").textContent = Math.floor(goal.percent) + "%";
  $("fill").style.width = Math.min(100, goal.percent) + "%";
  $("when").textContent = goal.ended
    ? C.labels.goalEnded
    : goal.period === "month" && goal.resetsAt
      ? fill(C.labels.goalResets, { date: dateText(goal.resetsAt) })
      : goal.deadline ? fill(C.labels.goalEnds, { date: dateText(goal.deadline) }) : "";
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
    <p class="label kicker" id="kicker"></p>
    <div class="head"><span class="title" id="title"></span><span class="sums" id="sums"></span></div>
    <div class="track" aria-hidden="true"><span class="fill" id="fill"></span></div>
    <div class="foot"><span><span class="percent" id="percent"></span> <span class="badge">${escapeHtml(labels.goalReached)}</span></span><span id="when"></span></div>
  </section>
</main>`,
    script: GOAL_JS,
    config: { feed: `/api/overlay/goal/${token}`, poll: GOAL_POLL_MS, preview: options.preview, lang: options.locale, labels, sample },
  });
}

const SUPPORTERS_CSS = `
.stage{position:fixed;inset:0;display:flex;align-items:flex-start;justify-content:flex-start;padding:16px}
.card.list{width:min(420px,100%);padding:18px 20px 16px;opacity:0;transition:opacity .4s ease}
.card.list.ready{opacity:1}
.list .rows{position:relative;margin:12px 0 0;padding:0;list-style:none;display:flex;flex-direction:column;gap:8px}
.list .rows li{display:flex;align-items:baseline;gap:12px;font-size:20px;font-weight:700;line-height:1.25;animation:rise .45s ease both}
.list .rank{flex:0 0 auto;min-width:1.6em;font-family:"Geist Mono",ui-monospace,monospace;font-size:14px;color:color-mix(in srgb,var(--accent) 70%,var(--text))}
.list .who{min-width:0;flex:1 1 auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.list .sum{flex:0 0 auto;font-variant-numeric:tabular-nums;color:color-mix(in srgb,var(--text) 80%,transparent)}
.list .sum:empty{display:none}
.card.ticker{width:100%;display:flex;align-items:center;gap:18px;padding:12px 18px;border-radius:16px}
.ticker .label{position:relative;flex:0 0 auto;margin:0}
.ticker .viewport{position:relative;flex:1 1 auto;min-width:0;overflow:hidden;mask-image:linear-gradient(90deg,transparent,#000 4%,#000 96%,transparent)}
.ticker .rows{margin:0;flex-direction:row;gap:0;width:max-content;animation:marquee var(--marquee,30s) linear infinite}
.ticker .rows li{padding-right:36px;animation:none}
@keyframes rise{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@keyframes marquee{from{transform:translateX(0)}to{transform:translateX(-50%)}}
@media (prefers-reduced-motion:reduce){.list .rows li{animation:none}.ticker .rows{animation:none;flex-wrap:wrap;width:auto}.ticker .rows li.copy{display:none}}
`;

const SUPPORTERS_JS = `
${SHARED_JS}
let shownText = "";
let look = null;
function row(entry, index, copy) {
  const item = document.createElement("li");
  if (copy) { item.className = "copy"; item.setAttribute("aria-hidden", "true"); }
  if (look && look.mode === "top") {
    const rank = document.createElement("span");
    rank.className = "rank";
    rank.textContent = (index + 1) + ".";
    item.appendChild(rank);
  }
  const who = document.createElement("span");
  who.className = "who";
  who.textContent = typeof entry.name === "string" && entry.name ? entry.name : C.labels.anonymous;
  const sum = document.createElement("span");
  sum.className = "sum";
  sum.textContent = typeof entry.amount === "number" && entry.currency ? money(entry.amount, entry.currency) : "";
  item.appendChild(who);
  item.appendChild(sum);
  return item;
}
function render(list, next) {
  const text = JSON.stringify([list, next]);
  if (text === shownText) return;
  shownText = text;
  look = next && typeof next === "object" ? next : { mode: "recent", ticker: false };
  applyColors(look);
  const card = $("card");
  const rows = $("rows");
  card.className = "card list" + (look.ticker ? " ticker" : "");
  $("heading").textContent = look.mode === "top" ? C.labels.topSupporters : C.labels.recentSupporters;
  rows.replaceChildren();
  const entries = Array.isArray(list) ? list.slice(0, 20) : [];
  entries.forEach((entry, index) => rows.appendChild(row(entry, index, false)));
  // The ticker scrolls a doubled list by half its width, so the loop has no seam.
  if (look.ticker) entries.forEach((entry, index) => rows.appendChild(row(entry, index, true)));
  rows.style.setProperty("--marquee", Math.max(12, entries.length * 4) + "s");
  card.hidden = entries.length === 0;
  card.classList.add("ready");
}
async function poll() {
  let delay = C.poll;
  try {
    const data = await feed();
    if (data && Array.isArray(data.supporters)) render(data.supporters, data.look);
    if (!data) delay = 60000;
  } catch { delay = C.poll * 2; }
  setTimeout(poll, delay);
}
if (C.preview) {
  let list = C.sample;
  let next = { mode: "recent", ticker: false };
  onPreview((data) => {
    if (Array.isArray(data.supporters)) list = data.supporters;
    if (data.look && typeof data.look === "object") next = data.look;
    render(list, next);
  });
  render(list, next);
} else poll();
`;

export function supportersOverlayPage({ token, options }) {
  const labels = overlayLabels(options.locale);
  const currency = options.currency ?? "EUR";
  return page({
    title: "quickpay supporters",
    locale: options.locale,
    accent: options.accent,
    css: SUPPORTERS_CSS,
    body: `<main class="stage">
  <section class="card list" id="card" hidden aria-live="polite">
    <p class="label" id="heading"></p>
    <div class="viewport"><ol class="rows" id="rows"></ol></div>
  </section>
</main>`,
    script: SUPPORTERS_JS,
    config: {
      feed: `/api/overlay/supporters/${token}`,
      poll: SUPPORTERS_POLL_MS,
      preview: options.preview,
      lang: options.locale,
      labels,
      sample: [
        { name: "Alex", amount: 25, currency },
        { name: "Mia", amount: 10, currency },
        { name: "Kuba", amount: 5, currency },
      ],
    },
  });
}

const scriptHash = (text) => `'sha256-${createHash("sha256").update(text, "utf8").digest("base64")}'`;

// Each overlay page runs exactly one script, the same for every seller, so the policy names it by hash and nothing
// else can run: no other inline script, no remote script, no plugins, no forms, no images and no media. Fonts and
// the feed come from quickpay itself. The dashboard preview frames the page from the same origin.
function policy(script) {
  return [
    "default-src 'none'",
    `script-src ${scriptHash(script)}`,
    "style-src 'unsafe-inline'",
    "font-src 'self'",
    "connect-src 'self'",
    "img-src 'none'",
    "media-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'self'",
  ].join("; ");
}

export const OVERLAY_CSP = Object.freeze({ alerts: policy(ALERT_JS), goal: policy(GOAL_JS), supporters: policy(SUPPORTERS_JS) });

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

/** The headers for an overlay page: alerts, goal or supporters. */
export function overlayHeaders(kind) {
  return { ...OVERLAY_HEADERS, "Content-Security-Policy": OVERLAY_CSP[kind] };
}
