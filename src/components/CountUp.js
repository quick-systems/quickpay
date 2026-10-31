"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "@/lib/browser-state";

export default function CountUp({ value, decimals = 0, suffix = "", duration = 900, className }) {
  const [display, setDisplay] = useState(0);
  const ref = useRef(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const node = ref.current;
    if (!node || reduced) return;
    let frame;
    let done = false;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0].isIntersecting || done) return;
        done = true;

        const start = performance.now();
        const tick = (now) => {
          const progress = duration <= 0 ? 1 : Math.min(1, (now - start) / duration);
          // Ease out so it decelerates into the final number.
          setDisplay(value * (1 - Math.pow(1 - progress, 3)));
          if (progress < 1) frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      },
      { threshold: 0.4 }
    );

    observer.observe(node);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [value, duration, reduced]);

  return (
    <span ref={ref} className={className}>
      {(reduced ? value : display).toFixed(decimals)}
      {suffix}
    </span>
  );
}
