import { useEffect, useState } from "react";

import { legalFetch } from "@/lib/legal-client";

// Buttons that send the browser to a Stripe page. Keep this file identical in quickpay and quickshop.
export const STRIPE_WAIT_MS = 30_000;

export const currentPath = () => `${window.location.pathname}${window.location.search}`;

/** fetch that gives up after timeoutMs, so a request that never answers cannot keep a button waiting. */
export function timedFetch(timeoutMs, base = (input, init) => fetch(input, init)) {
  return (input, init) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    return base(input, { ...init, signal: controller.signal }).finally(() => clearTimeout(timer));
  };
}

/** Asks one of our endpoints for a Stripe page. Resolves { url } or { message, timedOut } and never throws. */
export async function requestStripeUrl(endpoint, body, { request = timedFetch(STRIPE_WAIT_MS), legal = legalFetch } = {}) {
  try {
    const init = { method: "POST" };
    if (body !== undefined) {
      init.headers = { "Content-Type": "application/json" };
      init.body = JSON.stringify(body);
    }
    const response = await legal(endpoint, init, { request });
    const data = await response.json().catch(() => null);
    if (typeof data?.url === "string" && data.url) return { url: data.url };
    return { message: typeof data?.message === "string" && data.message ? data.message : null, timedOut: false };
  } catch (error) {
    return { message: null, timedOut: error?.name === "AbortError" };
  }
}

/** The error toast text for a Stripe button that could not open its page. */
export const stripeFailure = (result, fallback = "Please try again.") =>
  result?.timedOut ? "Stripe did not answer in time. Please try again." : result?.message || fallback;

/** Calls reset when the browser shows this page again from its back/forward cache. Returns the cleanup. */
export function resetOnPageShow(reset, target = typeof window === "undefined" ? null : window) {
  if (!target) return () => {};
  const onShow = (event) => {
    if (event.persisted) reset();
  };
  target.addEventListener("pageshow", onShow);
  return () => target.removeEventListener("pageshow", onShow);
}

/**
 * The waiting state behind Stripe buttons: one request at a time, the browser leaves on success, and any
 * failure clears the button before onError runs.
 */
export function stripeButtons({ setBusy, request, go = (url) => window.location.assign(url) }) {
  let pending = null;
  return {
    reset() {
      pending = null;
      setBusy(null);
    },
    async open(key, endpoint, body, onError) {
      if (pending) return false;
      pending = key;
      setBusy(key);
      const result = await requestStripeUrl(endpoint, body, request ? { request } : undefined);
      if (result.url) {
        go(result.url);
        return true;
      }
      pending = null;
      setBusy(null);
      onError?.(result, key);
      return false;
    },
  };
}

/** busy names the button waiting for Stripe; it clears after a failure and when the seller comes back with the back button. */
export function useStripeRedirect(onError) {
  const [busy, setBusy] = useState(null);
  const [buttons] = useState(() => stripeButtons({ setBusy }));
  useEffect(() => resetOnPageShow(buttons.reset), [buttons]);
  const open = (key, endpoint, body) => buttons.open(key, endpoint, body, onError);
  return { busy, open };
}
