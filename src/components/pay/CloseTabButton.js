"use client";

import { useEffect, useRef, useState } from "react";

import { secondaryLinkClass } from "@/components/pay/PayShell";

export default function CloseTabButton() {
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
        Close this tab
      </button>
      <p className="mt-3 min-h-4 text-xs font-medium text-white/40" role="status" aria-live="polite">
        {kept ? "Your browser kept the tab open. You can close it yourself." : ""}
      </p>
    </div>
  );
}
