"use client";

import { useEffect } from "react";

// Wide screens that support scroll timelines reveal .lp-reveal blocks in CSS, tied to the scroll. Everywhere else
// (phones, tablets, browsers without animation-timeline) this gives the same blocks a short one-time reveal as they
// come on screen, and [data-stagger] groups reveal their children one after another.
//
// Only blocks that are still below the screen when the page starts are hidden, and only from here, so without
// JavaScript or with reduced motion nothing is ever hidden. A block the page jumps past (a link to #pricing, a fast
// fling) counts as seen: the observer's root reaches far above the screen.
const SCROLL_LINKED = "(min-width: 1024px)";
const STEP_MS = 70;
const MAX_STEPS = 5;
const SETTLE_MS = 1100;

export default function ScrollReveal() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const scrollLinked = window.CSS?.supports?.("animation-timeline: view()") && window.matchMedia(SCROLL_LINKED).matches;

    const picked = new Set();
    for (const group of document.querySelectorAll("[data-stagger]")) {
      for (const child of group.children) picked.add(child);
    }
    if (!scrollLinked) {
      for (const node of document.querySelectorAll(".lp-reveal, .lp-reveal-scale")) {
        // A group that staggers its children reveals through them, not as one block.
        if (!node.querySelector("[data-stagger]")) picked.add(node);
      }
    }
    // A block inside a sideways scroller (a carousel) can sit off screen to the side for good, so the scroller
    // reveals as one block instead.
    for (const node of [...picked]) {
      for (let parent = node.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
        const { overflowX } = getComputedStyle(parent);
        if ((overflowX === "auto" || overflowX === "scroll") && parent.scrollWidth > parent.clientWidth) {
          picked.delete(node);
          picked.add(parent);
          break;
        }
      }
    }
    // Nested blocks would move twice: keep the outermost.
    const targets = [...picked].filter((node) => {
      for (let parent = node.parentElement; parent; parent = parent.parentElement) if (picked.has(parent)) return false;
      return true;
    });

    const fold = window.innerHeight;
    const waiting = targets.filter((node) => node.getBoundingClientRect().top > fold);
    if (!waiting.length) return;

    const timers = new Set();
    const show = (node, delay) => {
      node.style.setProperty("--rd", `${delay}ms`);
      node.dataset.reveal = "in";
      // Back to the element's own styles once it has settled, so hover transitions are not delayed.
      const id = window.setTimeout(() => {
        timers.delete(id);
        delete node.dataset.reveal;
        node.style.removeProperty("--rd");
      }, SETTLE_MS + delay);
      timers.add(id);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        const entering = entries.filter((entry) => entry.isIntersecting).map((entry) => entry.target);
        // Blocks that arrive together step in order; one arriving alone shows at once.
        entering.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
        entering.forEach((node, index) => {
          observer.unobserve(node);
          show(node, Math.min(index, MAX_STEPS) * STEP_MS);
        });
      },
      { rootMargin: "100000px 0px -8% 0px" }
    );
    for (const node of waiting) {
      node.dataset.reveal = "wait";
      observer.observe(node);
    }

    return () => {
      observer.disconnect();
      timers.forEach((id) => window.clearTimeout(id));
      for (const node of waiting) {
        delete node.dataset.reveal;
        node.style.removeProperty("--rd");
      }
    };
  }, []);

  return null;
}
