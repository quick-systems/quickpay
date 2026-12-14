"use client";

import { useSearchParams } from "next/navigation";
import { useCallback } from "react";

import { SETUP_PARAM } from "@/lib/setup-links";

function writeParam(value) {
  const url = new URL(window.location.href);
  if (value) url.searchParams.set(SETUP_PARAM, value);
  else url.searchParams.delete(SETUP_PARAM);
  window.history.replaceState(null, "", url);
}

// A setup flow is open while ?setup=<flow> is in the address, so any link can open it.
export function useSetup(flow) {
  const open = useSearchParams()?.get(SETUP_PARAM) === flow;
  const start = useCallback(() => writeParam(flow), [flow]);
  const close = useCallback(() => writeParam(null), []);
  return { open, start, close };
}
