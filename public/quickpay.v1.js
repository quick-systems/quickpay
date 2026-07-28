/**
 * quickpay WebPayment Service v1
 * Copyright (c) 2023-2025 xKotelek
 *
 * Drop this on a page and every <quickpay-checkout-button> becomes a working
 * Stripe checkout:
 *
 *   <quickpay-checkout-button website-id="..." checkout-button-id="...">
 *   </quickpay-checkout-button>
 *   <script src="https://quickpay.kotelek.dev/quickpay.v1.js"></script>
 *
 * The element contract is unchanged from the previous version, so pages that
 * already embed it keep working.
 */
(function () {
  "use strict";

  const API = new URL(document.currentScript?.src || "https://quickpay.kotelek.dev/").origin;
  const STRIPE_JS = "https://js.stripe.com/v3/";

  let checkoutOpen = false;
  let activeCheckout = null;

  const log = (...args) => console.log("[quickpay]", ...args);
  const warn = (...args) => console.warn("[quickpay]", ...args);

  function injectStyles() {
    if (document.getElementById("quickpay-styles")) return;

    const style = document.createElement("style");
    style.id = "quickpay-styles";
    // Matches the quickpay dashboard: near-black surfaces, hairline borders,
    // violet accent. Scoped to .quickpay-* so it cannot leak into the host page.
    style.textContent = `
      .quickpay-checkout-button{
        display:inline-flex;align-items:center;justify-content:center;gap:.5rem;
        cursor:pointer;font:inherit;font-weight:700;font-size:.875rem;line-height:1;
        padding:.8rem 1.5rem;border:0;border-radius:.75rem;
        background:#611aa8;color:#fff;
        transition:background .2s ease,transform .2s ease,box-shadow .2s ease;
      }
      .quickpay-checkout-button:hover{background:#7a2bcc;box-shadow:0 0 0 3px rgba(182,109,255,.18)}
      .quickpay-checkout-button:active{transform:scale(.98)}
      .quickpay-checkout-button:focus-visible{outline:2px solid #b66dff;outline-offset:2px}
      .quickpay-checkout-button[disabled]{background:#2a2233;color:rgba(255,255,255,.45);cursor:not-allowed;box-shadow:none}

      .quickpay-overlay{
        position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;
        padding:1rem;background:rgba(5,0,8,.75);backdrop-filter:blur(6px);
        opacity:0;pointer-events:none;transition:opacity .2s ease;
      }
      .quickpay-overlay.open{opacity:1;pointer-events:auto}

      .quickpay-modal{
        position:relative;width:100%;max-width:34rem;max-height:90vh;overflow:auto;
        border:1px solid rgba(255,255,255,.1);border-radius:1rem;
        background:#0d0a12;padding:3rem 1rem 1rem;
        box-shadow:0 24px 64px rgba(0,0,0,.6);
        transform:translateY(8px) scale(.98);transition:transform .2s ease;
      }
      .quickpay-overlay.open .quickpay-modal{transform:translateY(0) scale(1)}

      .quickpay-brand{
        position:absolute;top:1rem;left:1.25rem;
        font-family:ui-monospace,SFMono-Regular,Menlo,monospace;
        font-size:.625rem;letter-spacing:.2em;color:rgba(255,255,255,.35);
      }
      .quickpay-brand b{color:#b66dff;font-weight:700}

      .quickpay-close{
        position:absolute;top:.75rem;right:.75rem;width:2rem;height:2rem;
        display:flex;align-items:center;justify-content:center;
        border:1px solid rgba(255,255,255,.1);border-radius:.5rem;background:transparent;
        font-size:1.1rem;line-height:1;cursor:pointer;color:rgba(255,255,255,.5);
        transition:color .2s ease,border-color .2s ease;
      }
      .quickpay-close:hover{color:#fff;border-color:rgba(182,109,255,.4)}

      /* Stripe renders its own light surface inside, so give it a clean card. */
      .quickpay-frame{min-height:26rem;border-radius:.75rem;overflow:hidden;background:#fff}
    `;
    document.head.appendChild(style);
  }

  function loadStripeJs() {
    if (window.Stripe) return Promise.resolve();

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

  function buildOverlay() {
    let overlay = document.querySelector(".quickpay-overlay");
    if (overlay) return overlay;

    overlay = document.createElement("div");
    overlay.className = "quickpay-overlay";
    overlay.innerHTML = `
      <div class="quickpay-modal" role="dialog" aria-modal="true" aria-label="Checkout">
        <span class="quickpay-brand">QUICK<b>PAY</b></span>
        <button class="quickpay-close" aria-label="Close checkout">&times;</button>
        <div class="quickpay-frame"></div>
      </div>
    `;

    overlay.querySelector(".quickpay-close").addEventListener("click", closeCheckout);
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) closeCheckout();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && checkoutOpen) closeCheckout();
    });

    document.body.appendChild(overlay);
    return overlay;
  }

  function closeCheckout() {
    const overlay = document.querySelector(".quickpay-overlay");
    if (overlay) overlay.classList.remove("open");
    checkoutOpen = false;

    if (activeCheckout) {
      try {
        activeCheckout.destroy();
      } catch {
        // Already torn down by Stripe.
      }
      activeCheckout = null;
    }
  }

  async function openCheckout(websiteId, buttonId) {
    if (checkoutOpen) return;

    const overlay = buildOverlay();
    overlay.classList.add("open");
    checkoutOpen = true;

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

      await loadStripeJs();

      // Embedded Checkout for a direct charge runs against the connected account.
      const stripe = window.Stripe(data.publishable_key, { stripeAccount: data.stripe_account });
      activeCheckout = await stripe.initEmbeddedCheckout({ clientSecret: data.client_secret });
      activeCheckout.mount(".quickpay-frame");
    } catch (error) {
      warn("could not open checkout:", error.message);
      closeCheckout();
    }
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

      const button = document.createElement("button");
      button.className = "quickpay-checkout-button";
      button.type = "button";

      const price = data.button.price.toFixed(2);
      button.textContent = element.getAttribute("label") || `Buy ${data.button.name} - ${price} ${data.button.currency}`;

      if (!data.button.sellable) {
        button.disabled = true;
        button.title = "This shop cannot take payments right now";
      } else {
        button.addEventListener("click", () => openCheckout(websiteId, buttonId));
      }

      element.replaceChildren(button);
    } catch (error) {
      warn(`button ${buttonId} failed to load:`, error.message);
    }
  }

  function init() {
    injectStyles();

    const elements = document.querySelectorAll("quickpay-checkout-button");
    if (elements.length === 0) {
      log("no checkout buttons found on this page");
      return;
    }

    elements.forEach(hydrateButton);
    log(`initialised ${elements.length} checkout button(s)`);

    // Stripe sends the buyer back with ?quickpay=paid once payment completes.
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
