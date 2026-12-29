(function () {
  "use strict";

  const DEFAULT_API = "https://quickpay.kotelek.dev";
  const SELF = document.currentScript;

  function apiOrigin() {
    if (typeof HTMLScriptElement !== "function" || !(SELF instanceof HTMLScriptElement) || !SELF.src) return DEFAULT_API;
    let origin;
    try {
      origin = new URL(SELF.src).origin;
    } catch {
      return DEFAULT_API;
    }
    if (origin === DEFAULT_API) return origin;
    if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return origin;
    return DEFAULT_API;
  }

  const API = apiOrigin();
  const STRIPE_JS = "https://js.stripe.com/v3/";

  // Preview and test modes only work when the script is served by the page's own origin, i.e. inside quickpay.
  function ownOriginFlag(name) {
    if (typeof HTMLScriptElement !== "function" || !(SELF instanceof HTMLScriptElement)) return false;
    if (typeof SELF.hasAttribute !== "function" || !SELF.hasAttribute(name)) return false;
    try {
      return new URL(SELF.src).origin === window.location.origin;
    } catch {
      return false;
    }
  }

  const PREVIEW = ownOriginFlag("data-quickpay-preview");
  const SANDBOX = !PREVIEW && ownOriginFlag("data-quickpay-sandbox");

  const VARIANTS = ["solid", "outline", "soft"];
  const SHAPES = ["square", "rounded", "pill"];

  function sandboxOptions() {
    if (!SANDBOX) return {};
    let raw = null;
    try {
      raw = JSON.parse(SELF.getAttribute("data-quickpay-sandbox") || "{}");
    } catch {
      return {};
    }
    if (!raw || typeof raw !== "object") return {};
    return {
      variant: VARIANTS.includes(raw.variant) ? raw.variant : null,
      shape: SHAPES.includes(raw.shape) ? raw.shape : null,
      state: raw.state === "unavailable" || raw.state === "loading" ? raw.state : null,
      open: raw.open === true,
    };
  }

  const TEST = sandboxOptions();

  const DEFAULT_LABELS = {
    buy: "Buy {name} - {price} {currency}",
    cannotPay: "This shop cannot take payments right now",
    close: "Close checkout",
    logo: "Shop logo",
    noticeBefore: "You are buying from the seller of this site, who is responsible for this purchase and its delivery. quickpay runs the checkout. See the",
    noticeTerms: "terms",
    noticeAnd: "and the",
    noticePrivacy: "privacy policy",
    loading: "Opening Stripe...",
    errorTitle: "Could not load this payment",
    errorText: "Something went wrong on our side. Try again in a moment.",
    retry: "Try again",
    notPaidTitle: "Checkout canceled",
    notPaidText: "No charge was made",
    codeToggle: "Have a code?",
    codeLabel: "Discount or referral code",
    codeApply: "Apply",
    codeRemove: "Remove",
    codeApplied: "{code} applied",
    codeReferral: "Referral {code} applied",
    codeInvalid: "That code is not valid",
    codeExpired: "That code has expired",
    codeNotStarted: "That code is not active yet",
    codeUsedUp: "That code has been used up",
    codeNotHere: "That code does not apply to this product",
    codeFailed: "Could not apply the code. Try again.",
    tipChoose: "Choose an amount",
    tipOther: "Other amount",
    tipAmountHint: "From {min} to {max}",
    tipName: "Your name",
    tipNameHint: "Shown publicly. Leave it empty to stay anonymous.",
    tipMessage: "Message",
    tipMessageHint: "Optional. Shown publicly with your tip.",
    tipAmountError: "Enter an amount from {min} to {max}.",
    tipLinkError: "Links are not allowed in your name or message.",
    tipContinue: "Continue to payment",
    soldOut: "Sold out",
    notYetAvailable: "Not available yet",
    noLongerAvailable: "No longer available",
    notAvailable: "Not available",
    quantity: "Quantity",
    quantityLess: "One less",
    quantityMore: "One more",
    perMonth: "/ month",
    perYear: "/ year",
    trialNote: "Free trial, then billed automatically",
    renewsNote: "Renews automatically. Cancel anytime.",
  };
  let labels = DEFAULT_LABELS;

  function applyLabels(value) {
    if (!value || typeof value !== "object") return;
    const next = { ...DEFAULT_LABELS };
    for (const key of Object.keys(DEFAULT_LABELS)) {
      if (typeof value[key] === "string" && value[key].trim() && value[key].length <= 400) next[key] = value[key].replace(/[\u0000-\u001f\u007f]/g, " ");
    }
    labels = next;
  }

  function fillLabel(template, vars) {
    return template.replace(/\{(\w+)\}/g, (match, key) => (vars[key] === undefined ? match : String(vars[key])));
  }

  let checkoutOpen = false;
  let activeCheckout = null;
  let attempt = 0;
  let dialog = null;
  let scrollLock = null;
  let current = null;
  const themes = new Map();
  const products = new Map();
  const codeSites = new Set();
  const referrals = new Map();
  const CODE = /^[A-Z0-9_-]{2,32}$/;

  // Own-origin attributes only work when the script is served by the page's own origin (quickpay's product pages).
  function ownOrigin() {
    if (typeof HTMLScriptElement !== "function" || !(SELF instanceof HTMLScriptElement) || !SELF.src) return false;
    try {
      return new URL(SELF.src).origin === window.location.origin;
    } catch {
      return false;
    }
  }

  function urlReferral() {
    try {
      const value = String(new URL(window.location.href).searchParams.get("ref") || "").trim().toUpperCase();
      return CODE.test(value) ? value : null;
    } catch {
      return null;
    }
  }

  const URL_REF = urlReferral();
  const cookieName = (websiteId) => `qp_ref_${String(websiteId).replace(/[^A-Za-z0-9_]/g, "")}`;

  function storedReferral(websiteId) {
    try {
      const prefix = `${cookieName(websiteId)}=`;
      const entry = String(document.cookie || "").split("; ").find((part) => part.startsWith(prefix));
      if (!entry) return null;
      const [code, at] = decodeURIComponent(entry.slice(prefix.length)).split(".");
      return CODE.test(code) && Number(at) > 0 ? { code, at: Number(at) } : null;
    } catch {
      return null;
    }
  }

  // First touch wins: a link only sticks when no earlier referral is still remembered for this shop.
  function rememberReferral(websiteId, referral) {
    if (!referral || !CODE.test(String(referral.code)) || referrals.has(websiteId)) return;
    const earlier = storedReferral(websiteId);
    if (earlier) {
      referrals.set(websiteId, earlier);
      return;
    }
    const entry = { code: String(referral.code), at: Date.now() };
    referrals.set(websiteId, entry);
    const days = Math.min(Math.max(Number(referral.days) || 30, 1), 365);
    try {
      const secure = window.location.href.startsWith("https:") ? "; Secure" : "";
      document.cookie = `${cookieName(websiteId)}=${encodeURIComponent(`${entry.code}.${entry.at}`)}; Max-Age=${days * 86400}; Path=/; SameSite=Lax${secure}`;
    } catch {
      return;
    }
  }

  const referralFor = (websiteId) => referrals.get(websiteId) || storedReferral(websiteId);

  const log = (...args) => console.log("[quickpay]", ...args);
  const warn = (...args) => console.warn("[quickpay]", ...args);

  const HEX = /^#[0-9a-f]{6}$/i;
  const COLOR_VARS = {
    primary: "--qp-primary",
    accent: "--qp-accent",
    background: "--qp-bg",
    surface: "--qp-surface",
    text: "--qp-text",
    muted: "--qp-muted",
    button: "--qp-button",
    buttonText: "--qp-button-text",
    border: "--qp-border",
    hover: "--qp-hover",
    success: "--qp-success",
    error: "--qp-error",
    warning: "--qp-warning",
    info: "--qp-info",
  };
  const SHADOWS = { none: "none", soft: "0 12px 32px rgba(0,0,0,.18)", strong: "0 24px 64px rgba(0,0,0,.45)" };
  const SPACING = { compact: "12px", normal: "16px", roomy: "24px" };
  const WIDTHS = { narrow: "30rem", normal: "34rem", wide: "40rem" };
  const FIELD_RADIUS = { rectangular: "2px", rounded: "8px", pill: "999px" };
  const FONT = /^[A-Za-z0-9 ",\-_]{1,200}$/;
  const SYSTEM_FONT = '"Geist",ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif';

  function pick(value, allowed, fallback) {
    return Object.prototype.hasOwnProperty.call(allowed, value) ? value : fallback;
  }

  function cleanTheme(theme) {
    if (!theme || typeof theme !== "object") return null;
    const colors = theme.colors && typeof theme.colors === "object" ? theme.colors : {};
    const appearance = theme.appearance && typeof theme.appearance === "object" ? theme.appearance : {};
    const branding = theme.branding && typeof theme.branding === "object" ? theme.branding : {};
    const layout = theme.layout && typeof theme.layout === "object" ? theme.layout : {};
    const text = (value, max) => (typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max) : "");
    const number = (value, max) => (Number.isInteger(value) && value >= 0 && value <= max ? value : null);
    const out = { colors: {}, appearance: {}, branding: {}, layout: {} };
    for (const key of Object.keys(COLOR_VARS)) if (HEX.test(colors[key] || "")) out.colors[key] = colors[key];
    out.appearance.radius = number(appearance.radius, 28);
    out.appearance.buttonRadius = number(appearance.buttonRadius, 999);
    out.appearance.borderWidth = [0, 1, 2].includes(appearance.borderWidth) ? appearance.borderWidth : null;
    out.appearance.shadow = pick(appearance.shadow, SHADOWS, null);
    out.appearance.spacing = pick(appearance.spacing, SPACING, null);
    out.appearance.width = pick(appearance.width, WIDTHS, null);
    out.appearance.fieldShape = pick(appearance.fieldShape, FIELD_RADIUS, "rounded");
    out.appearance.buttonShape = SHAPES.includes(appearance.buttonShape) ? appearance.buttonShape : "rounded";
    out.appearance.buttonVariant = VARIANTS.includes(appearance.buttonVariant) ? appearance.buttonVariant : "solid";
    out.appearance.fontStack = typeof appearance.fontStack === "string" && FONT.test(appearance.fontStack) ? appearance.fontStack : null;
    out.branding.shopName = text(branding.shopName, 60);
    out.branding.tagline = text(branding.tagline, 120);
    out.branding.footer = text(branding.footer, 160);
    out.branding.logoUrl = safeLink(branding.logoUrl, { httpsOnly: true }) || "";
    out.layout.headerAlign = layout.headerAlign === "center" ? "center" : "left";
    out.layout.summary = ["top", "bottom", "hidden"].includes(layout.summary) ? layout.summary : "top";
    out.layout.mobile = layout.mobile === "centered" ? "centered" : "sheet";
    return out;
  }

  function buttonRadiusFor(shape, radius) {
    if (shape === "pill") return 999;
    if (shape === "square") return Math.min(radius ?? 2, 4);
    return radius;
  }

  function applyTheme(element, theme) {
    const vars = [...Object.values(COLOR_VARS), "--qp-radius", "--qp-button-radius", "--qp-border-width", "--qp-shadow", "--qp-pad", "--qp-width", "--qp-font", "--qp-field-radius"];
    for (const name of vars) element.style.removeProperty(name);
    element.removeAttribute("data-qp-variant");
    if (!theme) return;
    for (const [key, name] of Object.entries(COLOR_VARS)) if (theme.colors[key]) element.style.setProperty(name, theme.colors[key]);
    const a = theme.appearance;
    if (a.radius !== null) element.style.setProperty("--qp-radius", `${a.radius}px`);
    const buttonRadius = buttonRadiusFor(a.buttonShape, a.buttonRadius);
    if (buttonRadius !== null && buttonRadius !== undefined) element.style.setProperty("--qp-button-radius", `${buttonRadius}px`);
    if (a.borderWidth !== null) element.style.setProperty("--qp-border-width", `${a.borderWidth}px`);
    if (a.shadow) element.style.setProperty("--qp-shadow", SHADOWS[a.shadow]);
    if (a.spacing) element.style.setProperty("--qp-pad", SPACING[a.spacing]);
    if (a.width) element.style.setProperty("--qp-width", WIDTHS[a.width]);
    if (a.fontStack) element.style.setProperty("--qp-font", a.fontStack);
    element.style.setProperty("--qp-field-radius", FIELD_RADIUS[a.fieldShape]);
    element.setAttribute("data-qp-variant", a.buttonVariant);
  }

  function applyTestLook(element, theme) {
    if (TEST.variant) element.setAttribute("data-qp-variant", TEST.variant);
    if (TEST.shape) {
      const own = theme && theme.appearance.buttonRadius !== null ? Math.min(theme.appearance.buttonRadius, 28) : 12;
      element.style.setProperty("--qp-button-radius", `${buttonRadiusFor(TEST.shape, own)}px`);
    }
  }

  const BUTTON_CSS = `
    :host{all:initial;display:inline-block;vertical-align:middle;max-width:100%}
    :host([hidden]){display:none}
    .wrap{display:inline-flex;flex-direction:column;align-items:flex-start;gap:8px;max-width:100%;font-family:var(--qp-font,${SYSTEM_FONT});-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale}
    .button{
      box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:8px;
      min-height:44px;max-width:100%;margin:0;padding:11px 20px;
      border:1px solid transparent;border-radius:var(--qp-button-radius,12px);
      background:var(--qp-button,#611aa8);color:var(--qp-button-text,#fff);
      font:600 15px/1.25 var(--qp-font,${SYSTEM_FONT});letter-spacing:-.011em;text-align:center;text-decoration:none;
      cursor:pointer;-webkit-appearance:none;appearance:none;-webkit-tap-highlight-color:transparent;user-select:none;
      transition:background-color .16s ease,border-color .16s ease,color .16s ease,transform .12s ease;
    }
    .button:enabled:hover{background:var(--qp-hover,#7a2bcc)}
    .button:enabled:active{transform:scale(.98)}
    .button:focus-visible{outline:2px solid var(--qp-accent,#b66dff);outline-offset:2px}
    .wrap[data-qp-variant="outline"] .button:enabled{background:transparent;color:var(--qp-button,#611aa8);border-color:currentColor}
    .wrap[data-qp-variant="outline"] .button:enabled:hover{background:color-mix(in srgb,var(--qp-button,#611aa8) 8%,transparent)}
    .wrap[data-qp-variant="soft"] .button:enabled{background:color-mix(in srgb,var(--qp-button,#611aa8) 12%,transparent);color:var(--qp-button,#611aa8)}
    .wrap[data-qp-variant="soft"] .button:enabled:hover{background:color-mix(in srgb,var(--qp-button,#611aa8) 18%,transparent)}
    .wrap[data-tone="dark"][data-qp-variant="outline"] .button:enabled,
    .wrap[data-tone="dark"][data-qp-variant="soft"] .button:enabled{color:color-mix(in srgb,var(--qp-button,#611aa8) 45%,#fff)}
    .wrap[data-tone="dark"][data-qp-variant="soft"] .button:enabled{background:color-mix(in srgb,var(--qp-button,#611aa8) 30%,transparent)}
    .button:disabled{cursor:not-allowed;background:#e8e8ed;color:#8e8e93}
    .wrap[data-tone="dark"] .button:disabled{background:rgba(255,255,255,.08);color:rgba(255,255,255,.42)}
    .note{max-width:34ch;font:400 12px/1.4 var(--qp-font,${SYSTEM_FONT});color:#6e6e73}
    .wrap[data-tone="dark"] .note{color:rgba(255,255,255,.56)}
    .qty{display:inline-flex;align-items:center;gap:2px;border:1px solid rgba(0,0,0,.14);border-radius:var(--qp-button-radius,12px);font:600 14px/1 var(--qp-font,${SYSTEM_FONT});color:#1d1d1f}
    .wrap[data-tone="dark"] .qty{border-color:rgba(255,255,255,.16);color:#fff}
    .qty button{min-width:40px;min-height:40px;border:0;background:transparent;color:inherit;font:inherit;font-size:18px;cursor:pointer;border-radius:inherit}
    .qty button:disabled{opacity:.35;cursor:not-allowed}
    .qty button:focus-visible{outline:2px solid var(--qp-accent,#b66dff);outline-offset:-2px}
    .qty output{min-width:2.5ch;text-align:center;font-variant-numeric:tabular-nums}
    .skeleton{display:block;width:200px;max-width:100%;height:44px;border-radius:var(--qp-button-radius,12px);
      background:linear-gradient(90deg,rgba(0,0,0,.05),rgba(0,0,0,.1),rgba(0,0,0,.05));background-size:200% 100%;animation:qp-shimmer 1.4s ease-in-out infinite}
    .wrap[data-tone="dark"] .skeleton{background-image:linear-gradient(90deg,rgba(255,255,255,.05),rgba(255,255,255,.11),rgba(255,255,255,.05))}
    @keyframes qp-shimmer{from{background-position:100% 0}to{background-position:-100% 0}}
    @media (prefers-reduced-motion:reduce){.button{transition:none}.button:enabled:active{transform:none}.skeleton{animation:none}}
    @media (forced-colors:active){.button{border-color:ButtonText}}
  `;

  const DIALOG_CSS = `
    :host{all:initial}
    .overlay{
      position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;
      font-family:var(--qp-font,${SYSTEM_FONT});color:var(--qp-text,#fff);-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;
      visibility:hidden;pointer-events:none;transition:visibility 0s linear .24s;
    }
    .overlay *,.overlay *::before,.overlay *::after{box-sizing:border-box}
    .overlay.open{visibility:visible;pointer-events:auto;transition-delay:0s}
    .scrim{position:absolute;inset:0;background:rgba(0,0,0,.45);-webkit-backdrop-filter:blur(8px) saturate(120%);backdrop-filter:blur(8px) saturate(120%);opacity:0;transition:opacity .2s ease}
    .overlay.open .scrim{opacity:1}
    .sentinel{position:absolute;width:1px;height:1px;overflow:hidden;opacity:0}
    .modal{
      position:relative;display:flex;flex-direction:column;width:100%;max-width:var(--qp-width,34rem);
      max-height:calc(100vh - 48px);max-height:calc(100dvh - 48px);overflow:hidden;outline:none;
      border:var(--qp-border-width,1px) solid var(--qp-border,rgba(255,255,255,.1));border-radius:var(--qp-radius,16px);
      background:var(--qp-bg,#0d0a12);box-shadow:var(--qp-shadow,0 24px 64px rgba(0,0,0,.45));
      opacity:0;transform:translateY(10px) scale(.98);transition:opacity .2s ease,transform .26s cubic-bezier(.2,.8,.2,1);
    }
    .overlay.open .modal{opacity:1;transform:none}
    .head{flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:56px;padding:10px 12px 10px var(--qp-pad,16px);border-bottom:1px solid var(--qp-border,rgba(255,255,255,.1))}
    .head[data-align="center"]{position:relative;justify-content:center;padding:12px 56px;text-align:center}
    .head[data-align="center"] .close{position:absolute;right:12px;top:12px}
    .identity{display:flex;align-items:center;gap:10px;min-width:0}
    .head[data-align="center"] .identity{flex-direction:column;gap:6px}
    .logo{display:block;max-height:28px;max-width:120px;object-fit:contain}
    .names{display:flex;flex-direction:column;min-width:0}
    .shop{font-size:15px;font-weight:600;line-height:1.25;letter-spacing:-.011em;color:var(--qp-text,#fff);overflow-wrap:anywhere}
    .tagline{margin-top:2px;font-size:12px;line-height:1.4;color:var(--qp-muted,rgba(255,255,255,.6))}
    .brand{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:600;letter-spacing:-.005em;color:var(--qp-muted,rgba(255,255,255,.6))}
    .brand svg{width:14px;height:14px}
    .close{flex:0 0 auto;display:flex;align-items:center;justify-content:center;width:32px;height:32px;margin:0;padding:0;border:0;border-radius:999px;
      background:color-mix(in srgb,var(--qp-text,#fff) 8%,transparent);color:var(--qp-muted,rgba(255,255,255,.7));cursor:pointer;-webkit-appearance:none;appearance:none;
      transition:background-color .16s ease,color .16s ease}
    .close:hover{background:color-mix(in srgb,var(--qp-text,#fff) 14%,transparent);color:var(--qp-text,#fff)}
    .close:focus-visible,.retry:focus-visible,.legal a:focus-visible{outline:2px solid var(--qp-accent,#b66dff);outline-offset:2px}
    .close svg{width:14px;height:14px}
    .summary{flex:0 0 auto;display:flex;align-items:baseline;justify-content:space-between;gap:16px;margin:var(--qp-pad,16px) var(--qp-pad,16px) 0;padding:12px 14px;
      border:min(var(--qp-border-width,1px),1px) solid var(--qp-border,rgba(255,255,255,.1));border-radius:max(calc(var(--qp-radius,16px) - 6px),4px);
      background:var(--qp-surface,rgba(255,255,255,.04));font-size:15px;line-height:1.3}
    .summary[data-position="bottom"]{margin:0 var(--qp-pad,16px) var(--qp-pad,16px)}
    .summary-name{min-width:0;font-weight:500;color:var(--qp-text,#fff);overflow-wrap:anywhere}
    .summary-price{flex:0 0 auto;display:flex;align-items:baseline;gap:8px;font-weight:600;color:var(--qp-text,#fff);font-variant-numeric:tabular-nums}
    .summary-was{font-weight:400;font-size:13px;color:var(--qp-muted,rgba(255,255,255,.6));text-decoration:line-through}
    .code{flex:0 0 auto;display:flex;flex-direction:column;gap:6px;margin:10px var(--qp-pad,16px) 0;font-size:13px;line-height:1.4}
    .code[hidden]{display:none}
    .code-toggle{align-self:flex-start;margin:0;padding:2px 0;border:0;background:none;color:var(--qp-accent,#b66dff);font:600 13px/1.4 var(--qp-font,${SYSTEM_FONT});cursor:pointer;text-decoration:underline;text-underline-offset:3px;-webkit-appearance:none;appearance:none}
    .code-form{display:flex;gap:8px}
    .code-input{flex:1 1 auto;min-width:0;height:38px;padding:0 12px;border:1px solid var(--qp-border,rgba(255,255,255,.14));border-radius:var(--qp-field-radius,8px);background:var(--qp-surface,rgba(255,255,255,.04));
      color:var(--qp-text,#fff);font:500 14px/1 var(--qp-font,${SYSTEM_FONT});letter-spacing:.04em;text-transform:uppercase;outline:none}
    .code-input::placeholder{color:var(--qp-muted,rgba(255,255,255,.5));letter-spacing:0;text-transform:none}
    .code-input:focus{border-color:var(--qp-accent,#b66dff)}
    .code-input[aria-invalid="true"]{border-color:var(--qp-error,#ed4245)}
    .code-apply{flex:0 0 auto;height:38px;padding:0 14px;border:1px solid var(--qp-border,rgba(255,255,255,.14));border-radius:min(var(--qp-button-radius,10px),10px);background:transparent;
      color:var(--qp-text,#fff);font:600 13px/1 var(--qp-font,${SYSTEM_FONT});cursor:pointer;-webkit-appearance:none;appearance:none}
    .code-apply:hover:enabled{background:color-mix(in srgb,var(--qp-text,#fff) 6%,transparent)}
    .code-apply:disabled{opacity:.6;cursor:progress}
    .code-error{margin:0;color:var(--qp-error,#ed4245);font-size:12px}
    .code-applied{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 12px;border:1px solid color-mix(in srgb,var(--qp-success,#2dd4a7) 40%,transparent);
      border-radius:max(calc(var(--qp-radius,16px) - 8px),4px);background:color-mix(in srgb,var(--qp-success,#2dd4a7) 10%,transparent);color:var(--qp-text,#fff)}
    .code-applied strong{font-weight:600;letter-spacing:.02em}
    .code-remove{margin:0;padding:0;border:0;background:none;color:var(--qp-muted,rgba(255,255,255,.7));font:600 12px/1.4 var(--qp-font,${SYSTEM_FONT});cursor:pointer;text-decoration:underline;text-underline-offset:2px;-webkit-appearance:none;appearance:none}
    .code-toggle:focus-visible,.code-apply:focus-visible,.code-remove:focus-visible{outline:2px solid var(--qp-accent,#b66dff);outline-offset:2px}
    .body{position:relative;flex:1 1 auto;min-height:0;margin:var(--qp-pad,16px);overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;border-radius:max(calc(var(--qp-radius,16px) - 6px),0px)}
    .state{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;min-height:22rem;padding:24px;text-align:center;font-size:13px;line-height:1.45;color:var(--qp-muted,rgba(255,255,255,.6))}
    .state[hidden]{display:none}
    .state[data-kind="test"],.state[data-kind="preview"]{display:block;min-height:0;padding:0;text-align:left}
    .state-title{font-size:15px;font-weight:600;color:var(--qp-text,#fff)}
    .state-text{max-width:32ch}
    .spinner{width:22px;height:22px;border-radius:50%;border:2px solid color-mix(in srgb,var(--qp-text,#fff) 14%,transparent);border-top-color:var(--qp-accent,#b66dff);animation:qp-spin .8s linear infinite}
    .retry{margin-top:6px;min-height:36px;padding:0 16px;border:1px solid var(--qp-border,rgba(255,255,255,.14));border-radius:min(var(--qp-button-radius,10px),10px);background:transparent;
      color:var(--qp-text,#fff);font:600 13px/1 var(--qp-font,${SYSTEM_FONT});cursor:pointer;-webkit-appearance:none;appearance:none}
    .retry:hover{background:color-mix(in srgb,var(--qp-text,#fff) 6%,transparent)}
    .test{margin:0 0 12px;padding:12px 14px;border:1px solid color-mix(in srgb,var(--qp-warning,#f5b041) 45%,transparent);border-radius:max(calc(var(--qp-radius,16px) - 6px),4px);
      background:color-mix(in srgb,var(--qp-warning,#f5b041) 10%,transparent);font-size:12px;line-height:1.5;color:var(--qp-text,#fff)}
    .test-tag{display:inline-block;margin-right:6px;padding:1px 6px;border-radius:4px;background:var(--qp-warning,#f5b041);color:var(--qp-bg,#0d0a12);font-size:10px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;vertical-align:1px}
    .mock{display:flex;flex-direction:column;gap:10px;padding:16px;border:1px solid var(--qp-border,rgba(255,255,255,.1));border-radius:max(calc(var(--qp-radius,16px) - 6px),4px);background:var(--qp-surface,rgba(255,255,255,.04))}
    .mock-label{font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--qp-muted,rgba(255,255,255,.55))}
    .mock-row{display:grid;grid-template-columns:1fr 1fr;gap:10px}
    .mock-field{display:flex;align-items:center;height:44px;padding:0 12px;border:1px solid var(--qp-border,rgba(255,255,255,.14));border-radius:var(--qp-field-radius,8px);background:var(--qp-bg,#0d0a12);font-size:14px;color:var(--qp-muted,rgba(255,255,255,.5))}
    .mock-pay{display:flex;align-items:center;justify-content:center;height:44px;margin-top:4px;border:0;border-radius:var(--qp-field-radius,8px);background:var(--qp-button,#611aa8);color:var(--qp-button-text,#fff);font:600 15px/1 var(--qp-font,${SYSTEM_FONT});opacity:.9}
    .foot{flex:0 0 auto;display:flex;flex-direction:column;gap:6px;padding:0 var(--qp-pad,16px) var(--qp-pad,16px)}
    .foot:empty{display:none}
    .footer{margin:0;font-size:12px;line-height:1.5;color:var(--qp-muted,rgba(255,255,255,.6))}
    .legal{margin:0;font-size:11px;line-height:1.5;color:var(--qp-muted,rgba(255,255,255,.5))}
    .legal a{color:inherit;text-decoration:underline;text-underline-offset:2px}
    .legal a:hover{color:var(--qp-text,#fff)}
    .state[data-kind="tip"]{display:block;min-height:0;padding:0;text-align:left;font-size:14px;color:var(--qp-text,#fff)}
    .tip{display:flex;flex-direction:column;gap:16px;margin:0}
    .tip-label{display:block;margin:0 0 8px;font-size:13px;font-weight:600;color:var(--qp-text,#fff)}
    .chips{display:grid;grid-template-columns:repeat(auto-fit,minmax(4.5rem,1fr));gap:8px}
    .chip{min-height:44px;margin:0;padding:0 12px;border:1px solid var(--qp-border,rgba(255,255,255,.14));border-radius:var(--qp-field-radius,8px);background:var(--qp-surface,rgba(255,255,255,.04));
      color:var(--qp-text,#fff);font:600 15px/1 var(--qp-font,${SYSTEM_FONT});font-variant-numeric:tabular-nums;cursor:pointer;-webkit-appearance:none;appearance:none;transition:border-color .16s ease,background-color .16s ease,transform .12s ease}
    .chip:hover{border-color:color-mix(in srgb,var(--qp-accent,#b66dff) 60%,transparent)}
    .chip:active{transform:scale(.98)}
    .chip[aria-checked="true"]{border-color:var(--qp-button,#611aa8);background:color-mix(in srgb,var(--qp-button,#611aa8) 24%,transparent)}
    .field{display:flex;flex-direction:column;gap:6px;margin:0;font-size:13px;font-weight:600;color:var(--qp-text,#fff)}
    .input{width:100%;min-height:44px;margin:0;padding:10px 12px;border:1px solid var(--qp-border,rgba(255,255,255,.14));border-radius:var(--qp-field-radius,8px);background:var(--qp-bg,#0d0a12);
      color:var(--qp-text,#fff);font:400 15px/1.4 var(--qp-font,${SYSTEM_FONT});outline:none;-webkit-appearance:none;appearance:none;transition:border-color .16s ease,box-shadow .16s ease}
    .input::placeholder{color:var(--qp-muted,rgba(255,255,255,.45))}
    .input:focus{border-color:var(--qp-accent,#b66dff);box-shadow:0 0 0 3px color-mix(in srgb,var(--qp-accent,#b66dff) 22%,transparent)}
    .input[aria-invalid="true"]{border-color:var(--qp-error,#ef4444)}
    textarea.input{min-height:84px;resize:vertical}
    .money{position:relative}
    .money .input{padding-right:60px;font-variant-numeric:tabular-nums}
    .cur{position:absolute;right:12px;top:50%;transform:translateY(-50%);font-size:13px;font-weight:600;color:var(--qp-muted,rgba(255,255,255,.6));pointer-events:none}
    .hint{display:flex;justify-content:space-between;gap:12px;font-size:12px;font-weight:400;line-height:1.4;color:var(--qp-muted,rgba(255,255,255,.6))}
    .count{flex:0 0 auto;font-variant-numeric:tabular-nums}
    .tip-error{margin:0;padding:10px 12px;border:1px solid color-mix(in srgb,var(--qp-error,#ef4444) 45%,transparent);border-radius:var(--qp-field-radius,8px);
      background:color-mix(in srgb,var(--qp-error,#ef4444) 10%,transparent);font-size:13px;line-height:1.45;color:var(--qp-text,#fff)}
    .tip-error[hidden]{display:none}
    .pay{min-height:48px;margin:4px 0 0;border:0;border-radius:var(--qp-button-radius,12px);background:var(--qp-button,#611aa8);color:var(--qp-button-text,#fff);
      font:600 15px/1 var(--qp-font,${SYSTEM_FONT});cursor:pointer;-webkit-appearance:none;appearance:none;transition:background-color .16s ease,transform .12s ease}
    .pay:hover{background:var(--qp-hover,#7a2bcc)}
    .pay:active{transform:scale(.98)}
    .chip:focus-visible,.pay:focus-visible{outline:2px solid var(--qp-accent,#b66dff);outline-offset:2px}
    @keyframes qp-spin{to{transform:rotate(360deg)}}
    @media (max-width:640px){
      .overlay{padding:12px}
      .overlay[data-mobile="sheet"]{align-items:flex-end;padding:0}
      .overlay[data-mobile="sheet"] .modal{max-width:none;max-height:calc(100vh - 24px);max-height:calc(100dvh - 24px);border-bottom:0;
        border-radius:var(--qp-radius,16px) var(--qp-radius,16px) 0 0;padding-bottom:env(safe-area-inset-bottom);transform:translateY(100%)}
      .overlay[data-mobile="sheet"].open .modal{transform:none}
      .overlay[data-mobile="sheet"] .modal::before{content:"";flex:0 0 auto;width:36px;height:5px;margin:8px auto 0;border-radius:3px;background:color-mix(in srgb,var(--qp-text,#fff) 22%,transparent)}
      .overlay[data-mobile="sheet"] .head{min-height:48px}
      .mock-row{grid-template-columns:1fr}
    }
    @media (prefers-reduced-motion:reduce){
      .overlay,.scrim,.modal,.close,.chip,.pay,.input{transition:none}
      .modal,.overlay[data-mobile="sheet"] .modal{transform:none}
      .spinner{animation-duration:2.4s}
    }
  `;

  const GOAL_CSS = `
    :host{all:initial;display:block;max-width:100%}
    :host([hidden]){display:none}
    .goal{box-sizing:border-box;display:flex;flex-direction:column;gap:10px;width:100%;padding:16px 18px;border:1px solid rgba(0,0,0,.08);border-radius:16px;background:#fff;color:#1d1d1f;
      font-family:var(--qp-font,${SYSTEM_FONT});-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale}
    .goal[data-tone="dark"]{border-color:rgba(255,255,255,.1);background:rgba(255,255,255,.04);color:#f5f5f7}
    .head{display:flex;align-items:baseline;justify-content:space-between;gap:12px}
    .title{min-width:0;margin:0;font-size:16px;font-weight:700;line-height:1.3;letter-spacing:-.011em;overflow-wrap:anywhere}
    .pct{flex:0 0 auto;font-size:14px;font-weight:700;font-variant-numeric:tabular-nums;color:var(--qp-goal,#611aa8)}
    .goal[data-tone="dark"] .pct{color:color-mix(in srgb,var(--qp-goal,#b66dff) 65%,#fff)}
    .track{height:10px;border-radius:999px;background:rgba(0,0,0,.07);overflow:hidden}
    .goal[data-tone="dark"] .track{background:rgba(255,255,255,.1)}
    .fill{height:100%;width:0;border-radius:inherit;background:linear-gradient(90deg,var(--qp-goal,#611aa8),color-mix(in srgb,var(--qp-goal,#611aa8) 50%,#d9bbff));transition:width 1s cubic-bezier(.2,.8,.2,1)}
    .goal[data-reached] .fill{background:linear-gradient(90deg,#1a9d7a,#2dd4a7)}
    .foot{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 12px;font-size:13px;line-height:1.4;color:#6e6e73}
    .goal[data-tone="dark"] .foot{color:rgba(255,255,255,.6)}
    .sums{font-weight:600;font-variant-numeric:tabular-nums;color:#1d1d1f}
    .goal[data-tone="dark"] .sums{color:#f5f5f7}
    .skeleton{display:block;height:92px;border-radius:16px;background:linear-gradient(90deg,rgba(0,0,0,.04),rgba(0,0,0,.08),rgba(0,0,0,.04));background-size:200% 100%;animation:qp-shimmer 1.4s ease-in-out infinite}
    .skeleton[data-tone="dark"]{background-image:linear-gradient(90deg,rgba(255,255,255,.04),rgba(255,255,255,.09),rgba(255,255,255,.04))}
    @keyframes qp-shimmer{from{background-position:100% 0}to{background-position:-100% 0}}
    @media (prefers-reduced-motion:reduce){.fill{transition:none}.skeleton{animation:none}}
  `;

  const GOAL_REFRESH_MS = 60_000;
  const LANG = /^[a-z]{2}$/;

  // The page's language and, when the seller wrote one there, the one on the bar's own tag: that one goes before the
  // language set for the goal in quickpay, the page's after it.
  function goalLang(host) {
    const own = String(host.getAttribute("lang") || "").toLowerCase();
    const page = String(document.documentElement.getAttribute("lang") || "").slice(0, 2).toLowerCase();
    return `lang=${LANG.test(page) ? page : "en"}${LANG.test(own) ? `&tag=${own}` : ""}`;
  }

  function goalMoney(amount, currency, locale) {
    try {
      return new Intl.NumberFormat(locale, { style: "currency", currency }).format(amount);
    } catch {
      return `${plainAmount(amount, currency)} ${currency}`;
    }
  }

  function renderGoal(host, data, previous) {
    const goal = data.goal;
    const locale = String(data.locale || "en");
    const text = data.labels && typeof data.labels === "object" ? data.labels : {};
    const label = (key, fallback) => (typeof text[key] === "string" && text[key].length <= 200 ? text[key] : fallback);
    const card = shell(host, GOAL_CSS, "goal");
    card.setAttribute("data-tone", surfaceTone(host));
    const accent = host.getAttribute("accent");
    if (accent && HEX.test(accent)) card.style.setProperty("--qp-goal", accent);
    if (goal.reached) card.setAttribute("data-reached", "");
    card.setAttribute("role", "group");
    card.setAttribute("aria-label", String(goal.title));

    const head = element("div", "head");
    const percent = Math.max(0, Math.min(100, Number(goal.percent) || 0));
    head.append(element("p", "title", String(goal.title)), element("span", "pct", `${Math.floor(percent)}%`));
    const track = element("div", "track");
    track.setAttribute("role", "progressbar");
    track.setAttribute("aria-valuemin", "0");
    track.setAttribute("aria-valuemax", "100");
    track.setAttribute("aria-valuenow", String(Math.floor(percent)));
    const fill = element("div", "fill");
    fill.style.width = `${previous === undefined ? 0 : previous}%`;
    track.appendChild(fill);
    const foot = element("div", "foot");
    const sums = fillLabel(label("goalOf", "{raised} of {target}"), {
      raised: goalMoney(Number(goal.raised), String(goal.currency), locale),
      target: goalMoney(Number(goal.target), String(goal.currency), locale),
    });
    foot.appendChild(element("span", "sums", sums));
    let when = "";
    if (goal.reached) when = label("goalReached", "Goal reached");
    else if (goal.ended) when = label("goalEnded", "Ended");
    else if (goal.deadline) {
      let date = String(goal.deadline).slice(0, 10);
      try {
        date = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(goal.deadline));
      } catch {
      }
      when = fillLabel(label("goalEnds", "Ends {date}"), { date });
    }
    if (when) foot.appendChild(element("span", "", when));
    card.append(head, track, foot);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      fill.style.width = `${percent}%`;
    }));
    return percent;
  }

  async function hydrateGoal(host) {
    const goalId = host.getAttribute("goal-id");
    if (!goalId || !/^goal_[a-f0-9]{16}$/.test(goalId)) {
      warn("a goal bar is missing a valid goal-id");
      return;
    }
    const skeleton = shell(host, GOAL_CSS, "skeleton");
    skeleton.setAttribute("data-tone", surfaceTone(host));
    skeleton.setAttribute("aria-hidden", "true");
    let shown;
    const load = async () => {
      try {
        const response = await fetch(`${API}/api/goals/${encodeURIComponent(goalId)}/progress?${goalLang(host)}`);
        const data = await response.json();
        if (data.error || !data.goal) {
          warn(`goal ${goalId}: ${data.message || "not available"}`);
          if (shown === undefined) clearButton(host);
          return;
        }
        shown = renderGoal(host, data, shown);
      } catch (error) {
        warn(`goal ${goalId} failed to load:`, error.message);
        if (shown === undefined) clearButton(host);
      }
    };
    await load();
    const timer = setInterval(() => {
      if (!host.isConnected) {
        clearInterval(timer);
        started.delete(host);
      } else if (document.visibilityState === "visible") load();
    }, GOAL_REFRESH_MS);
  }

  function loadStripeJs() {
    if (typeof window.Stripe === "function") return Promise.resolve();

    return new Promise((resolve, reject) => {
      let script = document.querySelector(`script[src="${STRIPE_JS}"]`);
      const added = Boolean(script);
      if (!added) {
        script = document.createElement("script");
        script.src = STRIPE_JS;
      }
      script.addEventListener("load", resolve);
      script.addEventListener("error", () => {
        // A tag that failed never fires again: without it, the next try adds a new one.
        script.remove();
        reject(new Error("Stripe.js failed to load"));
      });
      if (!added) document.head.appendChild(script);
    });
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  const SVG = "http://www.w3.org/2000/svg";
  const CLOSE_ICON = ["M6 6l12 12", "M18 6L6 18"];
  const LOCK_ICON = ["M7 11V8a5 5 0 0 1 10 0v3", "M5.5 11h13v9.5h-13z"];

  function icon(paths) {
    const svg = document.createElementNS(SVG, "svg");
    for (const [name, value] of [["viewBox", "0 0 24 24"], ["fill", "none"], ["stroke", "currentColor"], ["stroke-width", "2"], ["stroke-linecap", "round"], ["stroke-linejoin", "round"], ["aria-hidden", "true"], ["focusable", "false"]]) {
      svg.setAttribute(name, value);
    }
    for (const d of paths) {
      const path = document.createElementNS(SVG, "path");
      path.setAttribute("d", d);
      svg.appendChild(path);
    }
    return svg;
  }

  function lightness(text) {
    const alpha = (value) => (value === undefined ? 1 : value.endsWith("%") ? parseFloat(value) / 100 : parseFloat(value));
    let match = text.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*(?:[,/]\s*([\d.]+%?)\s*)?\)$/);
    if (match) {
      const linear = (value) => {
        const c = Math.min(Math.max(Number(value) / 255, 0), 1);
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      };
      const y = 0.2126 * linear(match[1]) + 0.7152 * linear(match[2]) + 0.0722 * linear(match[3]);
      return { l: y > 0.008856 ? (116 * Math.cbrt(y) - 16) / 100 : (903.3 * y) / 100, a: alpha(match[4]) };
    }
    match = text.match(/^(oklch|oklab|lab|lch)\(\s*([\d.]+)(%?)[^/)]*(?:\/\s*([\d.]+%?)\s*)?\)$/);
    if (match) {
      let l = Number(match[2]);
      if (match[3] === "%" || match[1] === "lab" || match[1] === "lch") l /= 100;
      return { l, a: alpha(match[4]) };
    }
    return null;
  }

  function surfaceTone(node) {
    try {
      let current = node;
      while (current && current.nodeType === 1) {
        const color = lightness(String(window.getComputedStyle(current).backgroundColor || "").trim().toLowerCase());
        if (color && color.a >= 0.5) return color.l < 0.5 ? "dark" : "light";
        current = current.parentElement;
      }
    } catch {
      return "light";
    }
    return "light";
  }

  const ZERO_DECIMAL = new Set(["JPY"]);

  function plainAmount(price, currency) {
    return Number(price).toFixed(ZERO_DECIMAL.has(currency) ? 0 : 2);
  }

  function formatPrice(price, currency) {
    try {
      return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(price);
    } catch {
      return `${plainAmount(price, currency)} ${currency}`;
    }
  }

  // " / month" after the price of a subscription, nothing for a one-time product.
  function perInterval(product) {
    if (!product || !product.interval) return "";
    return ` ${product.interval === "year" ? labels.perYear : labels.perMonth}`;
  }

  function cleanInterval(value) {
    return value === "month" || value === "year" ? value : null;
  }

  function safeLink(value, { httpsOnly = false } = {}) {
    if (typeof value !== "string" || value.length > 512) return null;
    let url;
    try {
      url = new URL(value);
    } catch {
      return null;
    }
    if (url.username || url.password) return null;
    if (url.protocol === "https:") return url.href;
    if (!httpsOnly && url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1")) return url.href;
    return null;
  }

  function shell(host, css, className) {
    const root = host.shadowRoot || host.attachShadow({ mode: "open" });
    const content = element("div", className);
    root.replaceChildren(element("style", "", css), content);
    return content;
  }

  function buttonShell(host) {
    const wrap = shell(host, BUTTON_CSS, "wrap");
    wrap.setAttribute("data-tone", surfaceTone(host));
    return wrap;
  }

  function renderSkeleton(host) {
    const wrap = buttonShell(host);
    const bone = element("span", "skeleton");
    bone.setAttribute("aria-hidden", "true");
    wrap.appendChild(bone);
    host.setAttribute("aria-busy", "true");
  }

  function clearButton(host) {
    if (host.shadowRoot) host.shadowRoot.replaceChildren();
    host.removeAttribute("aria-busy");
  }

  const AVAILABILITY_LABELS = { sold_out: "soldOut", not_yet: "notYetAvailable", ended: "noLongerAvailable", inactive: "notAvailable" };

  // The buyer's words for why a product cannot be bought now, or null when it can.
  function availabilityNote(availability) {
    const key = AVAILABILITY_LABELS[availability];
    return key ? labels[key] : null;
  }

  // A stepper for products sold more than one at a time. Returns a function that reads the chosen quantity.
  function quantityPicker(wrap, max) {
    let value = 1;
    const box = element("div", "qty");
    box.setAttribute("role", "group");
    box.setAttribute("aria-label", labels.quantity);
    box.setAttribute("part", "quantity");
    const less = element("button", "", "\u2212");
    const more = element("button", "", "+");
    const shown = element("output", "", "1");
    less.type = "button";
    more.type = "button";
    less.setAttribute("aria-label", labels.quantityLess);
    more.setAttribute("aria-label", labels.quantityMore);
    shown.setAttribute("aria-live", "polite");
    const sync = () => {
      shown.textContent = String(value);
      less.disabled = value <= 1;
      more.disabled = value >= max;
    };
    less.addEventListener("click", () => {
      value = Math.max(1, value - 1);
      sync();
    });
    more.addEventListener("click", () => {
      value = Math.min(max, value + 1);
      sync();
    });
    sync();
    box.append(less, shown, more);
    wrap.appendChild(box);
    return () => value;
  }

  function renderButton(host, data, theme, onClick) {
    const wrap = buttonShell(host);
    wrap.setAttribute("part", "wrap");
    host.removeAttribute("aria-busy");
    applyTheme(wrap, theme);
    applyTestLook(wrap, theme);

    const button = element("button", "button");
    button.type = "button";
    button.setAttribute("part", "button");
    const price = plainAmount(data.button.price, data.button.currency);
    const interval = cleanInterval(data.button.interval);
    button.textContent =
      host.getAttribute("label") ||
      (data.button.tip ? String(data.button.name) : fillLabel(labels.buy, { name: data.button.name, price, currency: data.button.currency }) + perInterval({ interval }));
    wrap.appendChild(button);
    if (interval && data.button.sellable && !host.getAttribute("label")) {
      const terms = element("span", "note", Number(data.button.trial_days) > 0 ? labels.trialNote : labels.renewsNote);
      terms.setAttribute("part", "note");
      wrap.appendChild(terms);
    }

    const max = Math.min(100, Math.floor(Number(data.button.maxQuantity) || 1));
    if (data.button.sellable && !data.button.tip && max > 1) {
      const quantity = quantityPicker(wrap, max);
      wrap.insertBefore(wrap.lastChild, button);
      button.addEventListener("click", () => onClick(button, quantity()));
      button.setAttribute("aria-haspopup", "dialog");
      button.setAttribute("aria-expanded", "false");
      return button;
    }

    if (!data.button.sellable) {
      button.disabled = true;
      const note = element("span", "note", availabilityNote(data.button.availability) || labels.cannotPay);
      note.id = "quickpay-note";
      note.setAttribute("part", "note");
      button.setAttribute("aria-describedby", "quickpay-note");
      wrap.appendChild(note);
    } else {
      button.setAttribute("aria-haspopup", "dialog");
      button.setAttribute("aria-expanded", "false");
      button.addEventListener("click", () => onClick(button));
    }
    return button;
  }

  function lockScroll() {
    if (scrollLock) return;
    const body = document.body;
    scrollLock = { overflow: body.style.overflow, paddingRight: body.style.paddingRight };
    try {
      const gap = window.innerWidth - document.documentElement.clientWidth;
      if (gap > 0) body.style.paddingRight = `${(parseFloat(window.getComputedStyle(body).paddingRight) || 0) + gap}px`;
    } catch {
      scrollLock.paddingRight = body.style.paddingRight;
    }
    body.style.overflow = "hidden";
  }

  function unlockScroll() {
    if (!scrollLock) return;
    document.body.style.overflow = scrollLock.overflow;
    document.body.style.paddingRight = scrollLock.paddingRight;
    scrollLock = null;
  }

  function sentinel(toFirst) {
    const node = element("span", "sentinel");
    node.tabIndex = 0;
    node.setAttribute("aria-hidden", "true");
    node.addEventListener("focus", () => {
      const list = focusables();
      const target = toFirst ? list[0] : list[list.length - 1];
      (target || dialog.modal).focus();
    });
    return node;
  }

  function focusables() {
    if (!dialog) return [];
    return Array.from(dialog.modal.querySelectorAll("button, a, input, textarea")).filter((node) => !node.disabled);
  }

  function onKeydown(event) {
    if (event.key === "Escape" && checkoutOpen) closeCheckout();
  }

  function ensureDialog() {
    if (dialog && dialog.host.isConnected) return dialog;
    const host = document.createElement("quickpay-checkout");
    for (const [name, value] of [["display", "block"], ["position", "fixed"], ["top", "0"], ["left", "0"], ["width", "0"], ["height", "0"], ["margin", "0"], ["padding", "0"], ["border", "0"], ["z-index", "2147483000"]]) {
      host.style.setProperty(name, value, "important");
    }
    const overlay = shell(host, DIALOG_CSS, "overlay");
    const scrim = element("div", "scrim");
    const modal = element("div", "modal");
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.tabIndex = -1;
    const head = element("div", "head");
    const body = element("div", "body");
    const state = element("div", "state");
    const slot = element("slot");
    slot.setAttribute("name", "frame");
    body.append(state, slot);
    const foot = element("div", "foot");
    modal.append(head, body, foot);
    overlay.append(scrim, sentinel(false), modal, sentinel(true));

    const frame = document.createElement("div");
    frame.setAttribute("slot", "frame");
    for (const [name, value] of [["display", "block"], ["width", "100%"], ["margin", "0"], ["padding", "0"], ["border", "0"]]) frame.style.setProperty(name, value, "important");
    host.appendChild(frame);

    scrim.addEventListener("click", () => {
      if (!PREVIEW) closeCheckout();
    });
    document.addEventListener("keydown", onKeydown);
    document.body.appendChild(host);
    dialog = { host, overlay, modal, head, body, state, frame, foot, opener: null };
    return dialog;
  }

  function renderHeader(head, theme) {
    head.replaceChildren();
    const branding = theme ? theme.branding : null;
    head.setAttribute("data-align", theme ? theme.layout.headerAlign : "left");
    if (branding && (branding.logoUrl || branding.shopName)) {
      const identity = element("div", "identity");
      if (branding.logoUrl) {
        const logo = element("img", "logo");
        logo.alt = branding.shopName || labels.logo;
        logo.referrerPolicy = "no-referrer";
        logo.src = branding.logoUrl;
        identity.appendChild(logo);
      }
      const names = element("span", "names");
      if (branding.shopName) names.appendChild(element("span", "shop", branding.shopName));
      if (branding.tagline) names.appendChild(element("span", "tagline", branding.tagline));
      if (names.childNodes.length) identity.appendChild(names);
      head.appendChild(identity);
    } else {
      const brand = element("span", "brand");
      brand.append(icon(LOCK_ICON), "quickpay");
      head.appendChild(brand);
    }
    const close = element("button", "close");
    close.type = "button";
    close.setAttribute("aria-label", labels.close);
    close.appendChild(icon(CLOSE_ICON));
    close.addEventListener("click", closeCheckout);
    head.appendChild(close);
  }

  function showDialog(theme, product, opener, websiteId) {
    const d = ensureDialog();
    const reopening = checkoutOpen;
    applyTheme(d.overlay, theme);
    d.overlay.setAttribute("data-mobile", theme ? theme.layout.mobile : "sheet");
    renderHeader(d.head, theme);
    for (const old of d.modal.querySelectorAll(".summary, .code")) old.remove();
    const position = theme ? theme.layout.summary : "hidden";
    if (product && position !== "hidden") {
      const summary = element("div", "summary");
      summary.setAttribute("data-position", position);
      summary.append(element("span", "summary-name", product.name), element("span", "summary-price", product.tip ? "" : formatPrice(product.price, product.currency) + perInterval(product)));
      if (position === "top") d.modal.insertBefore(summary, d.body);
      else d.body.after(summary);
    }
    if (websiteId && codeSites.has(websiteId) && !(product && (product.tip || product.interval))) {
      const row = element("div", "code");
      d.modal.insertBefore(row, d.body);
    }
    const legal = d.foot.querySelector(".legal");
    d.foot.replaceChildren();
    if (theme && theme.branding.footer) d.foot.appendChild(element("p", "footer", theme.branding.footer));
    if (legal) d.foot.appendChild(legal);
    d.modal.setAttribute("aria-label", product ? product.name : "Checkout");

    d.overlay.classList.add("open");
    checkoutOpen = true;
    if (!reopening) {
      lockScroll();
      d.opener = opener || null;
      if (opener) {
        opener.setAttribute("aria-expanded", "true");
        const close = d.head.querySelector(".close");
        if (close) close.focus({ preventScroll: true });
      }
    }
    return d;
  }

  function setState(kind, detail = {}) {
    if (!dialog) return;
    const box = dialog.state;
    box.replaceChildren();
    box.removeAttribute("role");
    if (!kind) {
      box.setAttribute("hidden", "");
      box.removeAttribute("data-kind");
      return;
    }
    box.removeAttribute("hidden");
    box.setAttribute("data-kind", kind);
    if (kind === "loading") {
      box.setAttribute("role", "status");
      box.append(element("span", "spinner"), element("span", "state-text", labels.loading));
    } else if (kind === "tip") {
      box.appendChild(tipForm(detail.product, detail));
    } else if (kind === "error") {
      box.setAttribute("role", "alert");
      box.append(element("span", "state-title", detail.title || labels.errorTitle), element("span", "state-text", detail.message || labels.errorText));
      if (detail.retry) {
        const retry = element("button", "retry", labels.retry);
        retry.type = "button";
        retry.addEventListener("click", detail.retry);
        box.appendChild(retry);
      }
    } else {
      if (kind === "test") {
        const note = element("p", "test");
        note.setAttribute("role", "note");
        note.append(
          element("span", "test-tag", "Test mode"),
          "Buyers see Stripe's secure payment form here. This test stopped before payment: no checkout session was created and nothing can be charged."
        );
        box.appendChild(note);
      }
      box.appendChild(mockForm(detail.product, kind === "preview" ? "Stripe payment form (preview)" : "Stripe payment form"));
    }
  }

  function mockForm(product, title) {
    const mock = element("div", "mock");
    mock.setAttribute("aria-hidden", "true");
    mock.append(element("span", "mock-label", title), element("div", "mock-field", "Email"), element("div", "mock-field", "Card number"));
    const row = element("div", "mock-row");
    row.append(element("div", "mock-field", "MM / YY"), element("div", "mock-field", "CVC"));
    const pay = element("div", "mock-pay", product ? `Pay ${formatPrice(product.price, product.currency)}` : "Pay");
    mock.append(row, pay);
    return mock;
  }

  const LINK = /(?:[a-z][a-z0-9+.-]{1,20}:\/\/|\bwww\s*\.|discord(?:app)?\s*\.\s*(?:gg|com\s*\/\s*invite)|[\p{L}\p{N}-]+\s*\.\s*(?:com|net|org|io|gg|co|me|tv|xyz|ru|pl|de|uk|ly|app|dev|link|site|online|shop|store|live|stream|info)(?![\p{L}\p{N}]))/iu;

  function readAmount(value, currency) {
    const text = String(value || "").replace(/\s/g, "").replace(",", ".");
    if (!/^\d+(\.\d{1,2})?$/.test(text)) return NaN;
    const amount = Number(text);
    return ZERO_DECIMAL.has(currency) && !Number.isInteger(amount) ? NaN : amount;
  }

  function cleanTip(raw, currency) {
    if (!raw || typeof raw !== "object") return null;
    const min = Number(raw.min);
    const max = Number(raw.max);
    if (!Number.isFinite(min) || !Number.isFinite(max) || min <= 0 || max < min) return null;
    const suggested = (Array.isArray(raw.suggested) ? raw.suggested : [])
      .map(Number)
      .filter((value) => Number.isFinite(value) && value >= min && value <= max)
      .slice(0, 4);
    return { min, max, suggested, currency };
  }

  function tipField(label, control, hint, counter) {
    const field = element("label", "field");
    field.append(element("span", "", label), control);
    if (hint || counter) {
      const line = element("span", "hint");
      line.appendChild(element("span", "", hint || ""));
      if (counter) line.appendChild(counter);
      field.appendChild(line);
    }
    return field;
  }

  function tipForm(product, detail) {
    const tip = product.tip;
    const currency = product.currency;
    const choice = detail.choice || {};
    const range = { min: formatPrice(tip.min, currency), max: formatPrice(tip.max, currency) };
    const form = element("form", "tip");
    form.noValidate = true;

    const amount = element("input", "input");
    amount.type = "text";
    amount.inputMode = "decimal";
    amount.autocomplete = "off";
    amount.placeholder = plainAmount(tip.min, currency);
    const start = choice.amount !== undefined ? Number(choice.amount) : tip.suggested[Math.min(1, tip.suggested.length - 1)];
    if (start !== undefined && Number.isFinite(start)) amount.value = plainAmount(start, currency);

    const chips = [];
    if (tip.suggested.length) {
      const group = element("div", "chips");
      group.setAttribute("role", "radiogroup");
      group.setAttribute("aria-label", labels.tipChoose);
      for (const value of tip.suggested) {
        const chip = element("button", "chip", formatPrice(value, currency));
        chip.type = "button";
        chip.setAttribute("role", "radio");
        chip.addEventListener("click", () => {
          amount.value = plainAmount(value, currency);
          sync();
        });
        chips.push({ chip, value });
        group.appendChild(chip);
      }
      const block = element("div");
      block.append(element("span", "tip-label", labels.tipChoose), group);
      form.appendChild(block);
    }

    function sync() {
      const current = readAmount(amount.value, currency);
      for (const { chip, value } of chips) chip.setAttribute("aria-checked", String(current === value));
      amount.removeAttribute("aria-invalid");
    }
    amount.addEventListener("input", sync);
    sync();

    const money = element("div", "money");
    money.append(amount, element("span", "cur", currency));
    form.appendChild(tipField(tip.suggested.length ? labels.tipOther : labels.tipChoose, money, fillLabel(labels.tipAmountHint, range)));

    const name = element("input", "input");
    name.type = "text";
    name.maxLength = 32;
    name.autocomplete = "nickname";
    name.value = choice.name || "";
    form.appendChild(tipField(labels.tipName, name, labels.tipNameHint));

    const message = element("textarea", "input");
    message.maxLength = 200;
    message.rows = 3;
    message.value = choice.message || "";
    const counter = element("span", "count", `${message.value.length}/200`);
    message.addEventListener("input", () => {
      counter.textContent = `${message.value.length}/200`;
    });
    form.appendChild(tipField(labels.tipMessage, message, labels.tipMessageHint, counter));

    const error = element("p", "tip-error");
    error.setAttribute("role", "alert");
    if (detail.error) error.textContent = detail.error;
    else error.setAttribute("hidden", "");
    form.appendChild(error);

    const pay = element("button", "pay", labels.tipContinue);
    pay.type = "submit";
    form.appendChild(pay);

    const fail = (text, field) => {
      error.textContent = text;
      error.removeAttribute("hidden");
      if (field) {
        field.setAttribute("aria-invalid", "true");
        field.focus();
      }
    };

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const value = readAmount(amount.value, currency);
      if (!Number.isFinite(value) || value < tip.min || value > tip.max) return fail(fillLabel(labels.tipAmountError, range), amount);
      const supporter = { name: name.value.trim(), message: message.value.trim() };
      if (LINK.test(supporter.name)) return fail(labels.tipLinkError, name);
      if (LINK.test(supporter.message)) return fail(labels.tipLinkError, message);
      detail.onSubmit({ amount: plainAmount(value, currency), ...supporter });
    });
    return form;
  }

  function legalLink(href, label) {
    const link = document.createElement("a");
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = label;
    return link;
  }

  function showLegal(legal) {
    if (!dialog) return;
    const previous = dialog.foot.querySelector(".legal");
    if (previous) previous.remove();
    if (!legal || typeof legal !== "object") return;
    const terms = safeLink(legal.terms);
    const privacy = safeLink(legal.privacy);
    if (!terms || !privacy) return;
    const notice = element("p", "legal");
    notice.append(
      `${labels.noticeBefore} `,
      legalLink(terms, labels.noticeTerms),
      ` ${labels.noticeAnd} `,
      legalLink(privacy, labels.noticePrivacy),
      "."
    );
    dialog.foot.appendChild(notice);
  }

  function closeCheckout() {
    attempt++;
    current = null;
    const wasOpen = checkoutOpen;
    checkoutOpen = false;
    if (dialog) {
      dialog.overlay.classList.remove("open");
      showLegal(null);
      dialog.frame.replaceChildren();
      const opener = dialog.opener;
      dialog.opener = null;
      if (opener) {
        opener.setAttribute("aria-expanded", "false");
        if (opener.isConnected) opener.focus({ preventScroll: true });
      }
    }
    if (wasOpen) unlockScroll();

    if (activeCheckout) {
      try {
        activeCheckout.destroy();
      } catch {
      }
      activeCheckout = null;
    }
  }

  class CheckoutError extends Error {
    constructor(message, status, field, availability) {
      super(message);
      this.status = status;
      this.field = field || null;
      this.availability = availability || null;
    }
  }

  function sessionBody(websiteId, buttonId, code, choice) {
    const body = { website_id: websiteId, button_id: buttonId, return_url: window.location.href };
    if (choice) {
      body.amount = choice.amount;
      body.tip_name = choice.name;
      body.tip_message = choice.message;
    }
    if (current && current.page) body.page = current.page;
    if (current && current.page && current.lang) body.lang = current.lang;
    if (current && current.quantity > 1) body.quantity = current.quantity;
    if (code) body.code = code;
    const referral = referralFor(websiteId);
    if (referral) {
      body.ref = referral.code;
      body.ref_at = referral.at;
    }
    if (SANDBOX) body.dry_run = true;
    return body;
  }

  async function requestSession(websiteId, buttonId, code, choice) {
    const response = await fetch(`${API}/api/checkout-session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(sessionBody(websiteId, buttonId, code, choice)),
    });
    return { response, data: await response.json() };
  }

  function dropCheckout() {
    if (activeCheckout) {
      try {
        activeCheckout.destroy();
      } catch {
      }
      activeCheckout = null;
    }
    if (dialog) dialog.frame.replaceChildren();
  }

  async function mountSession(data, live, product) {
    showLegal(data.legal);
    if (current) {
      current.pricing = data.pricing && typeof data.pricing === "object" ? data.pricing : null;
      renderPricing();
      renderCodeRow();
    }
    if (SANDBOX) {
      setState("test", { product: current && current.pricing ? { ...product, price: Number(current.pricing.total) } : product });
      return;
    }
    if (!data.publishable_key) throw new Error("Publishable key is not configured");

    await loadStripeJs();
    if (!live()) return;

    const stripe = window.Stripe(data.publishable_key, { stripeAccount: data.stripe_account });
    const checkout = await stripe.initEmbeddedCheckout({ clientSecret: data.client_secret });
    if (!live()) {
      checkout.destroy();
      return;
    }
    dropCheckout();
    activeCheckout = checkout;
    activeCheckout.mount(dialog.frame);
    setState(null);
  }

  function showTipForm(websiteId, buttonId, product, choice, error) {
    attempt++;
    if (!dialog) return;
    dropCheckout();
    setSummaryPrice(null);
    setState("tip", { product, choice, error, onSubmit: (next) => startSession(websiteId, buttonId, product, next) });
  }

  function setSummaryPrice(text) {
    if (!dialog) return;
    const price = dialog.modal.querySelector(".summary-price");
    if (price) price.textContent = text || "";
  }

  async function startSession(websiteId, buttonId, product, choice) {
    const run = ++attempt;
    const live = () => checkoutOpen && run === attempt;
    setState("loading");
    dropCheckout();
    if (current) {
      current.busy = false;
      renderCodeRow();
    }

    try {
      const { response, data } = await requestSession(websiteId, buttonId, current && current.code, choice);
      if (!live()) return;
      if (data.error && data.code_error && current && current.code) {
        current.code = null;
        current.codeError = codeMessage(data.code_error);
        current.codeOpen = true;
        return startSession(websiteId, buttonId, product, choice);
      }
      if (data.error) throw new CheckoutError(data.message || "Checkout could not start", response.status, data.field, data.availability);
      // A tip is charged at the supporter's amount, never the button's base price, so the summary shows that amount.
      if (current) current.tipAmount = choice ? Number(choice.amount) : null;
      if (choice) setSummaryPrice(formatPrice(Number(choice.amount), product.currency));
      await mountSession(data, live, choice ? { ...product, price: Number(choice.amount) } : product);
    } catch (error) {
      warn("could not open checkout:", error.message);
      if (!live()) return;
      if (choice && error instanceof CheckoutError && error.status === 422 && error.field) {
        const range = { min: formatPrice(product.tip.min, product.currency), max: formatPrice(product.tip.max, product.currency) };
        showTipForm(websiteId, buttonId, product, choice, error.field === "amount" ? fillLabel(labels.tipAmountError, range) : labels.tipLinkError);
        return;
      }
      const message =
        error instanceof CheckoutError && error.status === 409 ? availabilityNote(error.availability) || labels.cannotPay : labels.errorText;
      setState("error", { message, retry: () => startSession(websiteId, buttonId, product, choice) });
    }
  }

  function codeMessage(reason) {
    if (reason === "expired") return labels.codeExpired;
    if (reason === "not_started") return labels.codeNotStarted || labels.codeExpired;
    if (reason === "used_up") return labels.codeUsedUp;
    if (reason === "product" || reason === "currency" || reason === "minimum") return labels.codeNotHere;
    return labels.codeInvalid;
  }

  // Applying a code replaces a checkout that is still opening. When the code is refused there is nothing to go back to,
  // so the checkout is opened again without it, and the reason stays on screen.
  function reopenIfEmpty() {
    if (activeCheckout || SANDBOX) return;
    const { websiteId, buttonId, product } = current;
    startSession(websiteId, buttonId, product);
  }

  async function applyCode(value) {
    if (!current || !checkoutOpen || current.busy) return;
    const code = String(value || "").trim().toUpperCase();
    if (!CODE.test(code)) {
      current.codeError = labels.codeInvalid;
      renderCodeRow();
      return;
    }
    const run = ++attempt;
    const live = () => checkoutOpen && run === attempt;
    current.busy = true;
    current.codeError = null;
    renderCodeRow();
    try {
      const { data } = await requestSession(current.websiteId, current.buttonId, code);
      if (!live()) return;
      current.busy = false;
      if (data.error) {
        current.codeError = data.code_error ? codeMessage(data.code_error) : labels.codeFailed;
        renderCodeRow();
        reopenIfEmpty();
        return;
      }
      current.code = code;
      current.codeOpen = false;
      setState("loading");
      dropCheckout();
      renderCodeRow();
      await mountSession(data, live, current.product);
    } catch (error) {
      warn("could not apply the code:", error.message);
      if (!live()) return;
      current.busy = false;
      current.codeError = labels.codeFailed;
      renderCodeRow();
      if (!activeCheckout && !SANDBOX) setState("error", { retry: () => startSession(current.websiteId, current.buttonId, current.product) });
    }
  }

  function removeCode() {
    if (!current) return;
    current.code = null;
    current.codeError = null;
    current.codeOpen = false;
    return startSession(current.websiteId, current.buttonId, current.product);
  }

  function renderPricing() {
    if (!dialog || !current) return;
    const price = dialog.modal.querySelector(".summary-price");
    if (!price) return;
    const pricing = current.pricing;
    const product = current.product;
    price.replaceChildren();
    if (pricing && pricing.discount && Number(pricing.total) < Number(pricing.list)) {
      price.append(element("span", "summary-was", formatPrice(Number(pricing.list), product.currency)), element("span", "", formatPrice(Number(pricing.total), product.currency)));
    } else if (product.tip) {
      if (current.tipAmount != null) price.append(formatPrice(current.tipAmount, product.currency));
    } else {
      price.append(formatPrice(product.price, product.currency) + perInterval(product));
    }
  }

  function renderCodeRow() {
    if (!dialog || !current) return;
    const row = dialog.modal.querySelector(".code");
    if (!row) return;
    row.replaceChildren();
    const pricing = current.pricing;
    const applied = current.code && pricing ? (pricing.discount ? pricing.discount.code : pricing.referral ? pricing.referral.code : null) : null;
    if (applied) {
      const chip = element("div", "code-applied");
      chip.setAttribute("role", "status");
      const text = element("span", "");
      const label = pricing.discount ? labels.codeApplied : labels.codeReferral;
      const [before, after] = label.split("{code}");
      text.append(before || "", element("strong", "", applied), after || "");
      if (pricing.discount) text.append(` (-${formatPrice(Number(pricing.discount.amount), current.product.currency)})`);
      const remove = element("button", "code-remove", labels.codeRemove);
      remove.type = "button";
      remove.addEventListener("click", removeCode);
      chip.append(text, remove);
      row.appendChild(chip);
      return;
    }
    if (!current.codeOpen) {
      const toggle = element("button", "code-toggle", labels.codeToggle);
      toggle.type = "button";
      toggle.setAttribute("aria-expanded", "false");
      toggle.addEventListener("click", () => {
        current.codeOpen = true;
        renderCodeRow();
        const input = row.querySelector(".code-input");
        if (input && typeof input.focus === "function") input.focus();
      });
      row.appendChild(toggle);
      return;
    }
    const form = element("form", "code-form");
    form.noValidate = true;
    const input = element("input", "code-input");
    input.type = "text";
    input.name = "code";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.maxLength = 32;
    input.placeholder = labels.codeLabel;
    input.setAttribute("aria-label", labels.codeLabel);
    if (current.draft) input.value = current.draft;
    input.addEventListener("input", () => {
      current.draft = input.value;
    });
    const apply = element("button", "code-apply", labels.codeApply);
    apply.type = "submit";
    apply.disabled = Boolean(current.busy);
    form.append(input, apply);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      applyCode(input.value);
    });
    row.appendChild(form);
    if (current.codeError) {
      const error = element("p", "code-error", current.codeError);
      error.id = "quickpay-code-error";
      error.setAttribute("role", "alert");
      input.setAttribute("aria-invalid", "true");
      input.setAttribute("aria-describedby", error.id);
      row.appendChild(error);
    }
  }

  function openCheckout(websiteId, buttonId, item, opener, page, quantity, lang) {
    if (checkoutOpen) return;
    const count = Number.isInteger(quantity) && quantity > 1 && !item.tip ? quantity : 1;
    // The summary shows the whole order; the server prices it again from the product and the quantity.
    const product = count > 1 ? { ...item, name: `${count} \u00d7 ${item.name}`, price: Math.round(item.price * count * 100) / 100 } : item;
    current = { websiteId, buttonId, product, quantity: count, page: page || null, lang: lang || null, code: null, pricing: null, codeOpen: false, codeError: null, busy: false, draft: "" };
    showDialog(themes.get(websiteId) || null, product, opener, websiteId);
    renderCodeRow();
    if (product.tip) return showTipForm(websiteId, buttonId, product, null, null);
    return startSession(websiteId, buttonId, product);
  }

  function preloaded(host) {
    if (!ownOrigin() || typeof host.hasAttribute !== "function" || !host.hasAttribute("data-quickpay-preload")) return null;
    try {
      const data = JSON.parse(host.getAttribute("data-quickpay-preload") || "null");
      return data && typeof data === "object" && data.button && typeof data.button === "object" ? data : null;
    } catch {
      return null;
    }
  }

  // On a product page the buyer can pick another language than the seller's; the checkout opens in it too.
  function pickedLang(host) {
    const lang = String(host.getAttribute("lang") || "").toLowerCase();
    return LANG.test(lang) ? lang : null;
  }

  async function hydrateButton(host) {
    const websiteId = host.getAttribute("website-id");
    const buttonId = host.getAttribute("checkout-button-id");
    const page = host.getAttribute("page");
    const lang = pickedLang(host);

    if (!websiteId || !buttonId) {
      warn("a button is missing website-id or checkout-button-id");
      return;
    }

    const preload = preloaded(host);
    if (!preload) {
      try {
        renderSkeleton(host);
      } catch (error) {
        warn("could not draw the button:", error.message);
      }
    }
    if (TEST.state === "loading") return;

    try {
      let data = preload;
      if (!data) {
        const response = await fetch(
          `${API}/api/checkout-button?website_id=${encodeURIComponent(websiteId)}&button_id=${encodeURIComponent(buttonId)}${URL_REF ? `&ref=${encodeURIComponent(URL_REF)}` : ""}`
        );
        data = await response.json();
      }

      if (data.error) {
        warn(`button ${buttonId}: ${data.message}`);
        clearButton(host);
        return;
      }

      applyLabels(data.labels);
      const theme = cleanTheme(data.theme);
      themes.set(websiteId, theme);
      if (data.codes === true) codeSites.add(websiteId);
      if (data.referral) rememberReferral(websiteId, data.referral);
      const currency = String(data.button.currency);
      const tip = cleanTip(data.button.tip, currency);
      const interval = tip ? null : cleanInterval(data.button.interval);
      const product = { name: String(data.button.name), price: Number(data.button.price), currency, ...(tip ? { tip } : {}), ...(interval ? { interval } : {}) };
      const available = !data.button.availability || data.button.availability === "available";
      const sellable = TEST.state === "unavailable" ? false : Boolean(data.button.sellable) && available;
      if (sellable) products.set(`${websiteId}:${buttonId}`, product);
      renderButton(host, { button: { ...data.button, tip, sellable } }, theme, (button, quantity) => openCheckout(websiteId, buttonId, product, button, page, quantity, lang));
      if (TEST.open && sellable) openCheckout(websiteId, buttonId, product, null, page, 1, lang);
    } catch (error) {
      warn(`button ${buttonId} failed to load:`, error.message);
      clearButton(host);
    }
  }

  function renderPreview(message) {
    applyLabels(message.labels);
    const theme = cleanTheme(message.theme);
    const sample = message.button && typeof message.button === "object" ? message.button : {};
    const product = {
      name: typeof sample.name === "string" ? sample.name.slice(0, 80) : "VIP rank",
      price: Number.isFinite(Number(sample.price)) ? Number(sample.price) : 9.99,
      currency: typeof sample.currency === "string" && /^[A-Z]{3}$/.test(sample.currency) ? sample.currency : "EUR",
    };
    const host = document.querySelector("quickpay-checkout-button") || document.body.appendChild(document.createElement("quickpay-checkout-button"));
    renderButton(host, { button: { ...product, sellable: true } }, theme, (button) => showPreviewCheckout(theme, product, button));
    if (message.open !== false) showPreviewCheckout(theme, product, null);
    else closeCheckout();
  }

  function showPreviewCheckout(theme, product, opener) {
    showDialog(theme, product, opener);
    showLegal({ terms: `${window.location.origin}/terms`, privacy: `${window.location.origin}/privacy` });
    setState("preview", { product });
  }

  const TAGS = "quickpay-checkout-button, quickpay-goal";
  const started = new WeakSet();

  function start(host) {
    if (started.has(host)) return undefined;
    started.add(host);
    return host.matches("quickpay-goal") ? hydrateGoal(host) : hydrateButton(host);
  }

  // Sites built with React, Vue and the like add buttons after the page has loaded.
  function watchForNew() {
    if (typeof MutationObserver !== "function") return;
    new MutationObserver((changes) => {
      const pending = [];
      for (const change of changes) {
        for (const node of change.addedNodes) {
          if (node.nodeType !== 1 || !node.isConnected) continue;
          if (node.matches(TAGS)) pending.push(start(node));
          for (const host of node.querySelectorAll(TAGS)) pending.push(start(host));
        }
      }
      if (pending.some(Boolean)) handleReturn(document.querySelectorAll("quickpay-checkout-button"), Promise.all(pending));
    }).observe(document.documentElement, { childList: true, subtree: true });
  }

  function init() {
    if (PREVIEW) {
      window.addEventListener("message", (event) => {
        if (event.origin !== window.location.origin || event.source !== window.parent) return;
        const message = event.data;
        if (!message || typeof message !== "object" || message.type !== "quickpay:preview") return;
        renderPreview(message);
      });
      if (window.parent !== window) window.parent.postMessage({ type: "quickpay:preview-ready" }, window.location.origin);
      return;
    }

    watchForNew();

    const goals = document.querySelectorAll("quickpay-goal");
    if (goals.length) {
      Array.from(goals, start);
      log(`initialised ${goals.length} goal bar(s)`);
    }

    const elements = document.querySelectorAll("quickpay-checkout-button");
    if (elements.length === 0) {
      if (!goals.length) log("no checkout buttons found on this page");
      return;
    }

    const hydrated = Promise.all(Array.from(elements, start));
    log(`initialised ${elements.length} checkout button(s)`);

    handleReturn(elements, hydrated);
  }

  // The buyer came back from paying. The address is only cleaned once there are buttons to check the payment with.
  function handleReturn(elements, hydrated) {
    if (!elements.length) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("quickpay") !== "paid") return;
    const sessionId = url.searchParams.get("quickpay_session");
    url.searchParams.delete("quickpay");
    url.searchParams.delete("quickpay_session");
    window.history.replaceState({}, "", url.toString());
    if (sessionId) checkReturn(sessionId, elements, hydrated);
    else log("payment completed");
  }

  // A bank or wallet page sends the buyer back here even when they canceled, so ask before calling it paid.
  async function checkReturn(sessionId, elements, hydrated) {
    const websites = [...new Set(Array.from(elements, (host) => host.getAttribute("website-id")).filter(Boolean))];
    for (const websiteId of websites) {
      let data;
      try {
        const response = await fetch(`${API}/api/checkout-session?website_id=${encodeURIComponent(websiteId)}&session_id=${encodeURIComponent(sessionId)}`);
        if (response.status === 404) continue;
        data = await response.json();
      } catch {
        return;
      }
      if (!data || data.error) return;
      if (data.status === "complete") {
        log("payment completed");
        // A subscription: the page can show the buyer where to manage it (cancel, change the card).
        if (data.mode === "subscription") {
          const manageUrl = safeLink(data.manage_url, { httpsOnly: true });
          window.dispatchEvent(new CustomEvent("quickpay:subscribed", { detail: { websiteId, buttonId: data.button_id || null, manageUrl } }));
        }
        return;
      }
      await hydrated;
      const product = products.get(`${websiteId}:${data.button_id}`);
      warn("the payment was not completed, nothing was charged");
      if (!product || checkoutOpen) return;
      const host = Array.from(elements).find((node) => node.getAttribute("website-id") === websiteId && node.getAttribute("checkout-button-id") === data.button_id);
      current = { websiteId, buttonId: data.button_id, product, page: host ? host.getAttribute("page") : null, lang: host ? pickedLang(host) : null, code: null, pricing: null, codeOpen: false, codeError: null, busy: false, draft: "" };
      showDialog(themes.get(websiteId) || null, product, null, websiteId);
      renderCodeRow();
      const retry = product.tip ? () => showTipForm(websiteId, data.button_id, product, null, null) : () => startSession(websiteId, data.button_id, product);
      setState("error", { title: labels.notPaidTitle, message: labels.notPaidText, retry });
      return;
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
