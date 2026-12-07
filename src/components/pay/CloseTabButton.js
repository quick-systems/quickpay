"use client";

import { useEffect, useRef, useState } from "react";

import { secondaryLinkClass } from "@/components/pay/PayShell";

const DEFAULT_LABELS = { close: "Close this tab", kept: "Your browser kept the tab open. You can close it yourself." };

export default function CloseTabButton({ labels = DEFAULT_LABELS }) {
  const [kept, setKept] = useState(false);
  const timer = useRef(null);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const close = () => {
    setKept(false);
    window.close();
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (!window.closed) setKept(true);
    }, 300);
  };

  return (
    <div>
      <button type="button" onClick={close} className={secondaryLinkClass}>
        {labels.close}
      </button>
      <p className="mt-3 min-h-4 text-xs font-medium text-white/40" role="status" aria-live="polite">
        {kept ? labels.kept : ""}
      </p>
    </div>
  );
}
