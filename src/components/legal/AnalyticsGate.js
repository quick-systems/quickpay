"use client";

import { useEffect } from "react";
import { Analytics } from "@vercel/analytics/next";

import { useCookieChoice } from "@/components/legal/useCookieChoice";

const consent = { allowed: false, granted: false };

const PRIVATE_PATHS = ["/shop/theme-preview/"];

export function consentedEvent(event) {
  if (!consent.allowed) return null;
  let path = "";
  try {
    path = new URL(event?.url ?? "", "http://localhost").pathname;
  } catch {
    return null;
  }
  return PRIVATE_PATHS.some((prefix) => path.startsWith(prefix)) ? null : event;
}

export function applyConsent(choice, reload) {
  const allowed = choice?.analytics === true;
  const withdrawn = consent.granted && choice?.analytics === false;
  consent.allowed = allowed;
  if (allowed) consent.granted = true;
  if (withdrawn) {
    consent.granted = false;
    reload();
  }
}

export default function AnalyticsGate({ version }) {
  const { choice } = useCookieChoice(version);
  useEffect(() => {
    applyConsent(choice, () => window.location.reload());
    return () => {
      consent.allowed = false;
    };
  }, [choice]);
  return choice?.analytics === true ? <Analytics beforeSend={consentedEvent} /> : null;
}
