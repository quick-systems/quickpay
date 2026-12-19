"use client";

import { useEffect, useRef, useState } from "react";

/** Whether the element is on screen. Starts false so server and client render the same. */
export function useInView(options = { threshold: 0.25 }) {
  const ref = useRef(null);
  const [inView, setInView] = useState(false);
  const { threshold, rootMargin } = options;

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold, rootMargin });
    observer.observe(node);
    return () => observer.disconnect();
  }, [threshold, rootMargin]);

  return [ref, inView];
}

/** Calls tick every `ms` while running is true and the tab is visible. */
export function useTicker(running, ms, tick) {
  const saved = useRef(tick);
  useEffect(() => {
    saved.current = tick;
  });

  useEffect(() => {
    if (!running) return;
    let id = null;
    const start = () => {
      if (id == null && document.visibilityState === "visible") id = window.setInterval(() => saved.current(), ms);
    };
    const stop = () => {
      if (id != null) window.clearInterval(id);
      id = null;
    };
    const onVisibility = () => (document.visibilityState === "visible" ? start() : stop());
    start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [running, ms]);
}

/** Runs a list of [delay, fn] steps one after another; cancels on unmount or when called again. */
export function useSequence() {
  const timers = useRef([]);
  const clear = () => {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
  };
  useEffect(() => clear, []);
  return (steps) => {
    clear();
    let total = 0;
    for (const [delay, fn] of steps) {
      total += delay;
      timers.current.push(window.setTimeout(fn, total));
    }
  };
}

/**
 * Progress through a tall, pinned section: 0 when its top reaches the top of the viewport, 1 when its bottom
 * reaches the bottom of the viewport. Calls onFrame(p, node) at most once per animation frame.
 */
export function usePinnedProgress(onFrame) {
  const ref = useRef(null);
  const frameRef = useRef(onFrame);
  useEffect(() => {
    frameRef.current = onFrame;
  });

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    let frame = 0;
    const read = () => {
      frame = 0;
      const rect = node.getBoundingClientRect();
      const total = rect.height - window.innerHeight;
      const p = total > 0 ? Math.min(1, Math.max(0, -rect.top / total)) : 0;
      frameRef.current?.(p, node);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    read();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  return ref;
}

/** Position and width of the pressed button in a segmented control, for the sliding thumb. */
export function useThumb(active) {
  const ref = useRef(null);
  const [box, setBox] = useState(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () => {
      const button = node.querySelector('[aria-pressed="true"], [aria-selected="true"]');
      if (button) setBox({ x: button.offsetLeft, w: button.offsetWidth });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [active]);
  return [ref, box];
}
