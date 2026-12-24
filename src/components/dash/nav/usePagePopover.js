"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

// Open on one page only: navigating away closes it without an effect. A press or focus outside closes it too, and
// Escape gives the focus back to its button.
export default function usePagePopover() {
  const pathname = usePathname();
  const [openOn, setOpenOn] = useState(null);
  const open = openOn !== null && openOn === pathname;
  const setOpen = (value) => setOpenOn(value ? pathname : null);
  const container = useRef(null);
  const toggle = useRef(null);

  useEffect(() => {
    if (!open) return;
    const outside = (event) => {
      if (!container.current?.contains(event.target)) setOpenOn(null);
    };
    const onKey = (event) => {
      if (event.key !== "Escape") return;
      setOpenOn(null);
      toggle.current?.focus();
    };
    document.addEventListener("mousedown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return { open, setOpen, container, toggle, pathname };
}
