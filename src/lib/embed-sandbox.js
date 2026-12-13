export const SANDBOX_CHOICES = Object.freeze({
  bg: Object.freeze(["light", "dark"]),
  variant: Object.freeze(["site", "solid", "outline", "soft"]),
  shape: Object.freeze(["site", "square", "rounded", "pill"]),
  state: Object.freeze(["live", "unavailable", "loading"]),
});

export const SANDBOX_LABEL_MAX = 80;

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ESCAPES[char]);

export const isSandboxId = (value) => typeof value === "string" && ID.test(value);

export function sandboxOptions(params, { full = true } = {}) {
  const get = (key) => (typeof params?.get === "function" ? params.get(key) : null);
  const choose = (key) => {
    const value = get(key);
    return full || key === "bg" ? (SANDBOX_CHOICES[key].includes(value) ? value : SANDBOX_CHOICES[key][0]) : SANDBOX_CHOICES[key][0];
  };
  const label = full
    ? String(get("label") ?? "")
        .replace(/[\u0000-\u001f\u007f]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, SANDBOX_LABEL_MAX)
    : "";
  return {
    bg: choose("bg"),
    variant: choose("variant"),
    shape: choose("shape"),
    state: choose("state"),
    label,
    open: full && get("open") === "1",
  };
}

export function sandboxQuery(options) {
  const query = new URLSearchParams();
  for (const key of Object.keys(SANDBOX_CHOICES)) {
    if (options[key] && options[key] !== SANDBOX_CHOICES[key][0]) query.set(key, options[key]);
  }
  if (options.label) query.set("label", String(options.label).slice(0, SANDBOX_LABEL_MAX));
  if (options.open) query.set("open", "1");
  return query;
}

function scriptConfig(options) {
  const config = {};
  if (options.variant !== "site") config.variant = options.variant;
  if (options.shape !== "site") config.shape = options.shape;
  if (options.state !== "live") config.state = options.state;
  if (options.open) config.open = true;
  return config;
}

const PAGE_CSS = `
  :root{color-scheme:light}
  html[data-bg="dark"]{color-scheme:dark}
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;background:#f5f5f7;color:#1d1d1f;-webkit-font-smoothing:antialiased}
  html[data-bg="dark"] body{background:#0b0b0e;color:#f5f5f7}
  main{max-width:880px;margin:0 auto;padding:48px 24px}
  .card{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:32px;align-items:center;padding:28px;border-radius:20px;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.04),0 8px 28px rgba(0,0,0,.05)}
  html[data-bg="dark"] .card{background:#16161b;box-shadow:none;outline:1px solid rgba(255,255,255,.06)}
  .art{aspect-ratio:4/3;border-radius:14px;background:linear-gradient(140deg,#ece8f4,#d9d2e8)}
  html[data-bg="dark"] .art{background:linear-gradient(140deg,#262030,#17141d)}
  .eyebrow{font-size:12px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:#86868b}
  h1{margin:8px 0 10px;font-size:28px;line-height:1.15;letter-spacing:-.02em;overflow-wrap:anywhere}
  p{margin:0 0 24px;font-size:15px;line-height:1.5;color:#6e6e73}
  html[data-bg="dark"] p{color:#a1a1a6}
  @media (max-width:640px){main{padding:20px 16px}.card{grid-template-columns:minmax(0,1fr);gap:20px;padding:18px}h1{font-size:24px}}
`;

export function sandboxPage({ websiteId, buttonId, title, options, mode = "sandbox" }) {
  const bg = SANDBOX_CHOICES.bg.includes(options?.bg) ? options.bg : "light";
  const preview = mode === "preview";
  const element = preview
    ? "<quickpay-checkout-button></quickpay-checkout-button>"
    : `<quickpay-checkout-button website-id="${escapeHtml(websiteId)}" checkout-button-id="${escapeHtml(buttonId)}"${options?.label ? ` label="${escapeHtml(options.label)}"` : ""}></quickpay-checkout-button>`;
  const script = preview
    ? '<script src="/quickpay.v1.js" data-quickpay-preview></script>'
    : `<script src="/quickpay.v1.js" data-quickpay-sandbox="${escapeHtml(JSON.stringify(scriptConfig(options ?? {})))}"></script>`;
  return `<!doctype html>
<html lang="en" data-bg="${bg}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${preview ? "Checkout preview" : "Checkout test"}</title>
<style>${PAGE_CSS}</style>
</head>
<body>
<main>
  <div class="card">
    <div class="art" aria-hidden="true"></div>
    <div>
      <span class="eyebrow">Sample store page</span>
      <h1>${escapeHtml(title || "Your product")}</h1>
      <p>This page stands in for your site. The button below is the real quickpay embed.</p>
      ${element}
    </div>
  </div>
</main>
${script}
</body>
</html>`;
}

export const SANDBOX_HEADERS = Object.freeze({
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
});
