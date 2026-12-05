"use client";

import { useEffect } from "react";
import { Analytics } from "@vercel/analytics/next";

import { useCookieChoice } from "@/components/legal/useCookieChoice";

const consent = { allowed: false, granted: false };

export function consentedEvent(event) {
  return consent.allowed ? event : null;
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

function ConsentedAnalytics({ version }) {
  const { choice } = useCookieChoice(version);
  useEffect(() => {
    applyConsent(choice, () => window.location.reload());
    return () => {
      consent.allowed = false;
    };
  }, [choice]);
  return choice?.analytics === true ? <Analytics beforeSend={consentedEvent} /> : null;
}

export default function AnalyticsGate({ choice, version }) {
  if (!choice) return <Analytics />;
  return <ConsentedAnalytics version={version} />;
}
