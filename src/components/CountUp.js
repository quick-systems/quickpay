"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Counts up to a value the first time it scrolls into view.
 *
 * Runs once and stops: a number that keeps re-animating every scroll is
 * distracting rather than impressive.
 */
export default function CountUp({ value, decimals = 0, suffix = "", duration = 900, className }) {
  const [display, setDisplay] = useState(0);
  const ref = useRef(null);
  const done = useRef(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setDisplay(value);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0].isIntersecting || done.current) return;
        done.current = true;

        const start = performance.now();
        const tick = (now) => {
          const progress = Math.min(1, (now - start) / duration);
          // Ease out so it decelerates into the final number.
          setDisplay(value * (1 - Math.pow(1 - progress, 3)));
          if (progress < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      },
      { threshold: 0.4 }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [value, duration]);

  return (
    <span ref={ref} className={className}>
      {display.toFixed(decimals)}
      {suffix}
    </span>
  );
}
