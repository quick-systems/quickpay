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
  const PREVIEW =
    typeof HTMLScriptElement === "function" &&
    SELF instanceof HTMLScriptElement &&
    typeof SELF.hasAttribute === "function" &&
    SELF.hasAttribute("data-quickpay-preview") &&
    (() => {
      try {
        return new URL(SELF.src).origin === window.location.origin;
      } catch {
        return false;
      }
    })();

  const DEFAULT_LABELS = {
    buy: "Buy {name} - {price} {currency}",
    cannotPay: "This shop cannot take payments right now",
    close: "Close checkout",
    logo: "Shop logo",
    noticeBefore: "You are buying from the seller of this site, who is responsible for this purchase and its delivery. quickpay runs the checkout. See the",
    noticeTerms: "terms",
    noticeAnd: "and the",
    noticePrivacy: "privacy policy",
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
    return template.replace(/\{(name|price|currency)\}/g, (match, key) => (vars[key] === undefined ? match : String(vars[key])));
  }

  let checkoutOpen = false;
  let activeCheckout = null;
  let previousBodyOverflow = "";
  const themes = new Map();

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
  const SHADOWS = { none: "none", soft: "0 12px 32px rgba(0,0,0,.28)", strong: "0 24px 64px rgba(0,0,0,.6)" };
  const SPACING = { compact: "12px", normal: "16px", roomy: "24px" };
  const WIDTHS = { narrow: "30rem", normal: "34rem", wide: "40rem" };
  const FIELD_RADIUS = { rectangular: "2px", rounded: "8px", pill: "999px" };
  const FONT = /^[A-Za-z0-9 ",\-_]{1,200}$/;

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
    out.appearance.buttonShape = ["square", "rounded", "pill"].includes(appearance.buttonShape) ? appearance.buttonShape : "rounded";
    out.appearance.buttonVariant = ["solid", "outline", "soft"].includes(appearance.buttonVariant) ? appearance.buttonVariant : "solid";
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

  function applyTheme(element, theme) {
    const vars = [...Object.values(COLOR_VARS), "--qp-radius", "--qp-button-radius", "--qp-border-width", "--qp-shadow", "--qp-pad", "--qp-width", "--qp-font", "--qp-field-radius"];
    for (const name of vars) element.style.removeProperty(name);
    element.removeAttribute("data-qp-variant");
    if (!theme) return;
    for (const [key, name] of Object.entries(COLOR_VARS)) if (theme.colors[key]) element.style.setProperty(name, theme.colors[key]);
    const a = theme.appearance;
    if (a.radius !== null) element.style.setProperty("--qp-radius", `${a.radius}px`);
    const buttonRadius = a.buttonShape === "pill" ? 999 : a.buttonShape === "square" ? Math.min(a.buttonRadius ?? 2, 4) : a.buttonRadius;
    if (buttonRadius !== null && buttonRadius !== undefined) element.style.setProperty("--qp-button-radius", `${buttonRadius}px`);
    if (a.borderWidth !== null) element.style.setProperty("--qp-border-width", `${a.borderWidth}px`);
    if (a.shadow) element.style.setProperty("--qp-shadow", SHADOWS[a.shadow]);
    if (a.spacing) element.style.setProperty("--qp-pad", SPACING[a.spacing]);
    if (a.width) element.style.setProperty("--qp-width", WIDTHS[a.width]);
    if (a.fontStack) element.style.setProperty("--qp-font", a.fontStack);
    element.style.setProperty("--qp-field-radius", FIELD_RADIUS[a.fieldShape]);
    element.setAttribute("data-qp-variant", a.buttonVariant);
  }

  function injectStyles() {
    if (document.getElementById("quickpay-styles")) return;

    const style = document.createElement("style");
    style.id = "quickpay-styles";
    style.textContent = `
      quickpay-checkout-button{display:inline-block;line-height:0}

      .quickpay-overlay,.quickpay-overlay *,
      .quickpay-checkout-button{box-sizing:border-box}

      .quickpay-checkout-button{
        display:inline-flex;align-items:center;justify-content:center;gap:.5rem;
        cursor:pointer;font-weight:700;font-size:14px;line-height:1;text-align:center;
        font-family:var(--qp-font,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif);
        margin:0;padding:12px 24px;border:2px solid transparent;border-radius:var(--qp-button-radius,12px);
        background:var(--qp-button,#611aa8);color:var(--qp-button-text,#fff);text-decoration:none;-webkit-appearance:none;appearance:none;
        transition:background .2s ease,transform .2s ease,box-shadow .2s ease,color .2s ease;
      }
      .quickpay-checkout-button:hover{background:var(--qp-hover,#7a2bcc);box-shadow:0 0 0 3px color-mix(in srgb,var(--qp-accent,#b66dff) 22%,transparent)}
      .quickpay-checkout-button[data-qp-variant="outline"]{background:transparent;color:var(--qp-button,#611aa8);border-color:var(--qp-button,#611aa8)}
      .quickpay-checkout-button[data-qp-variant="outline"]:hover{background:color-mix(in srgb,var(--qp-button,#611aa8) 12%,transparent)}
      .quickpay-checkout-button[data-qp-variant="soft"]{background:color-mix(in srgb,var(--qp-button,#611aa8) 18%,transparent);color:var(--qp-button,#611aa8)}
      .quickpay-checkout-button[data-qp-variant="soft"]:hover{background:color-mix(in srgb,var(--qp-button,#611aa8) 28%,transparent)}
      .quickpay-checkout-button:active{transform:scale(.98)}
      .quickpay-checkout-button:focus-visible{outline:2px solid var(--qp-accent,#b66dff);outline-offset:2px}
      .quickpay-checkout-button[disabled]{background:#2a2233;color:rgba(255,255,255,.45);border-color:transparent;cursor:not-allowed;box-shadow:none}

      .quickpay-overlay{
        position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;
        padding:16px;background:rgba(5,0,8,.75);backdrop-filter:blur(6px);
        font-family:var(--qp-font,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif);
        opacity:0;pointer-events:none;transition:opacity .2s ease;color:var(--qp-text,#fff);
      }
      .quickpay-overlay.open{opacity:1;pointer-events:auto}

      .quickpay-modal{
        position:relative;display:flex;flex-direction:column;
        width:100%;max-width:var(--qp-width,34rem);max-height:90vh;max-height:90dvh;overflow:hidden;
        border:var(--qp-border-width,1px) solid var(--qp-border,rgba(255,255,255,.1));border-radius:var(--qp-radius,16px);
        background:var(--qp-bg,#0d0a12);box-shadow:var(--qp-shadow,0 24px 64px rgba(0,0,0,.6));
        transform:translateY(8px) scale(.98);transition:transform .2s ease;
      }
      .quickpay-overlay.open .quickpay-modal{transform:translateY(0) scale(1)}

      .quickpay-head{
        flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;
        gap:16px;padding:12px 12px 12px calc(var(--qp-pad,16px) + 4px);
      }
      .quickpay-head[data-align="center"]{justify-content:center;padding:calc(var(--qp-pad,16px) - 4px) 52px;text-align:center;position:relative}
      .quickpay-head[data-align="center"] .quickpay-close{position:absolute;right:12px;top:12px}
      .quickpay-identity{display:flex;align-items:center;gap:10px;min-width:0}
      .quickpay-head[data-align="center"] .quickpay-identity{flex-direction:column;gap:6px}
      .quickpay-logo{display:block;max-height:28px;max-width:120px;object-fit:contain}
      .quickpay-names{min-width:0}
      .quickpay-shop{display:block;font-size:15px;font-weight:700;line-height:1.25;color:var(--qp-text,#fff);overflow-wrap:anywhere}
      .quickpay-tagline{display:block;margin-top:2px;font-size:12px;line-height:1.4;color:var(--qp-muted,rgba(255,255,255,.55))}

      .quickpay-brand{
        font-family:ui-monospace,SFMono-Regular,Menlo,monospace;
        font-size:10px;letter-spacing:.2em;line-height:1;color:var(--qp-muted,rgba(255,255,255,.35));
      }
      .quickpay-brand b{color:var(--qp-accent,#b66dff);font-weight:700}

      .quickpay-close{
        flex:0 0 auto;width:32px;height:32px;padding:0;
        display:flex;align-items:center;justify-content:center;
        border:1px solid var(--qp-border,rgba(255,255,255,.1));border-radius:min(var(--qp-button-radius,8px),8px);background:transparent;
        font-family:inherit;font-size:18px;line-height:1;cursor:pointer;color:var(--qp-muted,rgba(255,255,255,.5));
        -webkit-appearance:none;appearance:none;
        transition:color .2s ease,border-color .2s ease;
      }
      .quickpay-close:hover{color:var(--qp-text,#fff);border-color:var(--qp-accent,rgba(182,109,255,.4))}
      .quickpay-close:focus-visible{outline:2px solid var(--qp-accent,#b66dff);outline-offset:2px}

      .quickpay-summary{
        flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;gap:12px;
        margin:0 var(--qp-pad,16px) calc(var(--qp-pad,16px) - 4px);padding:12px 14px;
        border:var(--qp-border-width,1px) solid var(--qp-border,rgba(255,255,255,.1));border-radius:max(calc(var(--qp-radius,16px) - 6px),0px);
        background:var(--qp-surface,rgba(255,255,255,.04));font-size:13px;
      }
      .quickpay-summary[data-position="bottom"]{margin:calc(var(--qp-pad,16px) - 4px) var(--qp-pad,16px) 12px}
      .quickpay-summary-name{min-width:0;color:var(--qp-text,#fff);font-weight:600;overflow-wrap:anywhere}
      .quickpay-summary-price{flex:0 0 auto;color:var(--qp-accent,#b66dff);font-weight:800;font-variant-numeric:tabular-nums}

      .quickpay-body{
        flex:1 1 auto;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;
        margin:0 var(--qp-pad,16px) var(--qp-pad,16px);border-radius:max(calc(var(--qp-radius,16px) - 4px),0px);background:transparent;
      }
      .quickpay-frame{min-height:24rem}

      .quickpay-footer{flex:0 0 auto;margin:0 calc(var(--qp-pad,16px) + 4px) 8px;font-size:12px;line-height:1.5;color:var(--qp-muted,rgba(255,255,255,.55))}

      .quickpay-legal{
        flex:0 0 auto;margin:0 calc(var(--qp-pad,16px) + 4px) 14px;font-size:11px;line-height:1.5;color:var(--qp-muted,rgba(255,255,255,.45));
      }
      .quickpay-legal a{color:inherit;text-decoration:underline}
      .quickpay-legal a:hover{color:var(--qp-text,#fff)}

      .quickpay-loading{
        display:flex;align-items:center;justify-content:center;
        min-height:24rem;color:rgba(255,255,255,.4);font-size:13px;
      }
      .quickpay-spinner{
        width:22px;height:22px;border-radius:50%;
        border:2px solid rgba(255,255,255,.15);border-top-color:var(--qp-accent,#b66dff);
        animation:quickpay-spin .7s linear infinite;
      }

      .quickpay-mock{display:flex;flex-direction:column;gap:12px;padding:18px;border-radius:max(calc(var(--qp-radius,16px) - 4px),0px);background:var(--qp-bg,#0d0a12);border:1px dashed var(--qp-border,rgba(255,255,255,.15))}
      .quickpay-mock-label{font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:var(--qp-muted,rgba(255,255,255,.45))}
      .quickpay-mock-row{display:grid;grid-template-columns:1fr 1fr;gap:10px}
      .quickpay-mock-field{height:42px;border:1px solid var(--qp-border,rgba(255,255,255,.15));border-radius:var(--qp-field-radius,8px);background:var(--qp-surface,rgba(255,255,255,.04));display:flex;align-items:center;padding:0 12px;font-size:13px;color:var(--qp-muted,rgba(255,255,255,.5))}
      .quickpay-mock-pay{height:44px;border:0;border-radius:var(--qp-field-radius,8px);background:var(--qp-button,#611aa8);color:var(--qp-button-text,#fff);font:inherit;font-weight:700;font-size:14px}

      @keyframes quickpay-spin{to{transform:rotate(360deg)}}
      @media (max-width:640px){
        .quickpay-overlay[data-mobile="sheet"]{align-items:flex-end;padding:0}
        .quickpay-overlay[data-mobile="sheet"] .quickpay-modal{max-width:none;max-height:92vh;max-height:92dvh;border-radius:var(--qp-radius,16px) var(--qp-radius,16px) 0 0;border-bottom:0}
        .quickpay-mock-row{grid-template-columns:1fr}
      }
      @media (prefers-reduced-motion:reduce){
        .quickpay-spinner{animation-duration:2s}
        .quickpay-overlay,.quickpay-modal,.quickpay-checkout-button{transition:none}
      }
    `;
    document.head.appendChild(style);
  }

  function loadStripeJs() {
    if (typeof window.Stripe === "function") return Promise.resolve();

    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${STRIPE_JS}"]`);
      if (existing) {
        existing.addEventListener("load", resolve);
        existing.addEventListener("error", reject);
        return;
      }

      const script = document.createElement("script");
      script.src = STRIPE_JS;
      script.onload = resolve;
      script.onerror = () => reject(new Error("Stripe.js failed to load"));
      document.head.appendChild(script);
    });
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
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

  function renderHeader(head, theme) {
    head.replaceChildren();
    const branding = theme ? theme.branding : null;
    head.setAttribute("data-align", theme ? theme.layout.headerAlign : "left");
    if (branding && (branding.logoUrl || branding.shopName)) {
      const identity = element("div", "quickpay-identity");
      if (branding.logoUrl) {
        const logo = element("img", "quickpay-logo");
        logo.alt = branding.shopName || labels.logo;
        logo.referrerPolicy = "no-referrer";
        logo.src = branding.logoUrl;
        identity.appendChild(logo);
      }
      const names = element("span", "quickpay-names");
      if (branding.shopName) names.appendChild(element("span", "quickpay-shop", branding.shopName));
      if (branding.tagline) names.appendChild(element("span", "quickpay-tagline", branding.tagline));
      if (names.childNodes.length) identity.appendChild(names);
      head.appendChild(identity);
    } else {
      const brand = element("span", "quickpay-brand", "QUICK");
      brand.appendChild(element("b", "", "PAY"));
      head.appendChild(brand);
    }
    const close = element("button", "quickpay-close", "×");
    close.type = "button";
    close.setAttribute("aria-label", labels.close);
    close.addEventListener("click", closeCheckout);
    head.appendChild(close);
  }

  function buildOverlay(theme, product) {
    let overlay = document.querySelector(".quickpay-overlay");
    if (!overlay) {
      overlay = element("div", "quickpay-overlay");
      const modal = element("div", "quickpay-modal");
      modal.setAttribute("role", "dialog");
      modal.setAttribute("aria-modal", "true");
      modal.setAttribute("aria-label", "Checkout");
      const head = element("div", "quickpay-head");
      const body = element("div", "quickpay-body");
      body.appendChild(element("div", "quickpay-loading")).appendChild(element("span", "quickpay-spinner"));
      body.appendChild(element("div", "quickpay-frame"));
      modal.append(head, body);
      overlay.appendChild(modal);
      overlay.addEventListener("click", (event) => {
        if (event.target === overlay && !PREVIEW) closeCheckout();
      });
      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && checkoutOpen) closeCheckout();
      });
      document.body.appendChild(overlay);
    }
    applyTheme(overlay, theme);
    overlay.setAttribute("data-mobile", theme ? theme.layout.mobile : "sheet");
    const modal = overlay.querySelector(".quickpay-modal");
    renderHeader(overlay.querySelector(".quickpay-head"), theme);
    for (const old of modal.querySelectorAll(".quickpay-summary,.quickpay-footer")) old.remove();
    const position = theme ? theme.layout.summary : "hidden";
    if (product && position !== "hidden") {
      const summary = element("div", "quickpay-summary");
      summary.setAttribute("data-position", position);
      summary.append(element("span", "quickpay-summary-name", product.name), element("span", "quickpay-summary-price", formatPrice(product.price, product.currency)));
      const body = modal.querySelector(".quickpay-body");
      if (position === "top") modal.insertBefore(summary, body);
      else body.after(summary);
    }
    if (theme && theme.branding.footer) {
      const footer = element("p", "quickpay-footer", theme.branding.footer);
      const legal = modal.querySelector(".quickpay-legal");
      if (legal) modal.insertBefore(footer, legal);
      else modal.appendChild(footer);
    }
    return overlay;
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

  function legalLink(href, label) {
    const link = document.createElement("a");
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = label;
    return link;
  }

  function showLegal(overlay, legal) {
    const previous = overlay.querySelector(".quickpay-legal");
    if (previous) previous.remove();
    if (!legal || typeof legal !== "object") return;
    const terms = safeLink(legal.terms);
    const privacy = safeLink(legal.privacy);
    if (!terms || !privacy) return;
    const notice = document.createElement("p");
    notice.className = "quickpay-legal";
    notice.append(
      `${labels.noticeBefore} `,
      legalLink(terms, labels.noticeTerms),
      ` ${labels.noticeAnd} `,
      legalLink(privacy, labels.noticePrivacy),
      "."
    );
    overlay.querySelector(".quickpay-modal").appendChild(notice);
  }

  function showSpinner(overlay, visible) {
    const spinner = overlay.querySelector(".quickpay-loading");
    if (spinner) spinner.style.display = visible ? "flex" : "none";
  }

  function closeCheckout() {
    const overlay = document.querySelector(".quickpay-overlay");
    if (overlay) {
      overlay.classList.remove("open");
      showSpinner(overlay, true);
      showLegal(overlay, null);
      const frame = overlay.querySelector(".quickpay-frame");
      if (frame) frame.replaceChildren();
    }
    checkoutOpen = false;

    document.body.style.overflow = previousBodyOverflow;

    if (activeCheckout) {
      try {
        activeCheckout.destroy();
      } catch {
      }
      activeCheckout = null;
    }
  }

  async function openCheckout(websiteId, buttonId, product) {
    if (checkoutOpen) return;

    const overlay = buildOverlay(themes.get(websiteId) || null, product);
    overlay.classList.add("open");
    checkoutOpen = true;
    showSpinner(overlay, true);

    previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    try {
      const response = await fetch(`${API}/api/checkout-session`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          website_id: websiteId,
          button_id: buttonId,
          return_url: window.location.href,
        }),
      });

      const data = await response.json();
      if (data.error) throw new Error(data.message || "Checkout could not start");
      if (!data.publishable_key) throw new Error("Publishable key is not configured");
      showLegal(overlay, data.legal);

      await loadStripeJs();

      const stripe = window.Stripe(data.publishable_key, { stripeAccount: data.stripe_account });
      activeCheckout = await stripe.initEmbeddedCheckout({ clientSecret: data.client_secret });
      activeCheckout.mount(overlay.querySelector(".quickpay-frame"));
      showSpinner(overlay, false);
    } catch (error) {
      warn("could not open checkout:", error.message);
      closeCheckout();
    }
  }

  function renderButton(element, data, theme, onClick) {
    const button = document.createElement("button");
    button.className = "quickpay-checkout-button";
    button.type = "button";
    applyTheme(button, theme);

    const price = plainAmount(data.button.price, data.button.currency);
    button.textContent = element.getAttribute("label") || fillLabel(labels.buy, { name: data.button.name, price, currency: data.button.currency });

    if (!data.button.sellable) {
      button.disabled = true;
      button.title = labels.cannotPay;
    } else {
      button.addEventListener("click", onClick);
    }

    element.replaceChildren(button);
  }

  async function hydrateButton(element) {
    const websiteId = element.getAttribute("website-id");
    const buttonId = element.getAttribute("checkout-button-id");

    if (!websiteId || !buttonId) {
      warn("a button is missing website-id or checkout-button-id");
      return;
    }

    try {
      const response = await fetch(
        `${API}/api/checkout-button?website_id=${encodeURIComponent(websiteId)}&button_id=${encodeURIComponent(buttonId)}`
      );
      const data = await response.json();

      if (data.error) {
        warn(`button ${buttonId}: ${data.message}`);
        return;
      }

      applyLabels(data.labels);
      const theme = cleanTheme(data.theme);
      themes.set(websiteId, theme);
      const product = { name: String(data.button.name), price: Number(data.button.price), currency: String(data.button.currency) };
      renderButton(element, data, theme, () => openCheckout(websiteId, buttonId, product));
    } catch (error) {
      warn(`button ${buttonId} failed to load:`, error.message);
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
    renderButton(host, { button: { ...product, sellable: true } }, theme, () => showPreviewCheckout(theme, product));
    if (message.open !== false) showPreviewCheckout(theme, product);
    else closeCheckout();
  }

  function showPreviewCheckout(theme, product) {
    const overlay = buildOverlay(theme, product);
    overlay.classList.add("open");
    checkoutOpen = true;
    showSpinner(overlay, false);
    showLegal(overlay, { terms: `${window.location.origin}/terms`, privacy: `${window.location.origin}/privacy` });
    const frame = overlay.querySelector(".quickpay-frame");
    const mock = element("div", "quickpay-mock");
    mock.append(element("span", "quickpay-mock-label", "Stripe payment form (preview)"), element("div", "quickpay-mock-field", "Email"), element("div", "quickpay-mock-field", "Card number"));
    const row = element("div", "quickpay-mock-row");
    row.append(element("div", "quickpay-mock-field", "MM / YY"), element("div", "quickpay-mock-field", "CVC"));
    const pay = element("button", "quickpay-mock-pay", `Pay ${formatPrice(product.price, product.currency)}`);
    pay.type = "button";
    pay.tabIndex = -1;
    mock.append(row, pay);
    frame.replaceChildren(mock);
  }

  function init() {
    injectStyles();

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

    const elements = document.querySelectorAll("quickpay-checkout-button");
    if (elements.length === 0) {
      log("no checkout buttons found on this page");
      return;
    }

    elements.forEach(hydrateButton);
    log(`initialised ${elements.length} checkout button(s)`);

    const url = new URL(window.location.href);
    if (url.searchParams.get("quickpay") === "paid") {
      log("payment completed");
      url.searchParams.delete("quickpay");
      window.history.replaceState({}, "", url.toString());
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
