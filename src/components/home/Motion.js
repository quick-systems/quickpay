"use client";

import { useEffect } from "react";

// The homepage's one motion helper. It renders nothing and only writes attributes and custom properties, so the
// sections stay server components and describe their motion in markup:
//
//   data-reveal="up|left|right|scale|rise|fade"        reveals once as it scrolls into view, from a short blur
//                                                       to crisp; an inline --i delays it by that many steps
//   data-reveal-stagger="up|..."                        reveals each child in turn
//   data-band                                           the section's top hairline lights up as it arrives
//   .lp-reveal, .lp-reveal-scale                        the same as data-reveal="up" and "scale"
//   data-steps (with [data-step] inside)                steps light up as they pass the reading line, both ways,
//                                                       in order; data-steps="free" lets parallel paths light
//                                                       each on its own
//   data-parallax (with .lp-depth layers inside)        layers follow a fine pointer by their --depth
//   data-magnet (and primary or white .lp-btn-lg)       the button leans a few pixels towards a fine pointer
//   data-tilt (and .lp-mode-card, .lp-lift)             the card tips towards a fine pointer
//
// Nothing is hidden until this runs, and only blocks still below the screen are hidden then, so the page reads in
// full without JavaScript and nothing that is already visible blinks. Reduced motion skips all of it: every step
// shows as reached and every block as revealed, straight from the CSS. globals.css keeps the full list of motion
// primitives, at the top of the landing section.
const REVEAL = "[data-reveal], .lp-reveal, .lp-reveal-scale";
const STAGGER = "[data-reveal-stagger]";
const MAGNET = "[data-magnet], .lp-btn-primary.lp-btn-lg, .lp-btn-white.lp-btn-lg";
const TILT = "[data-tilt], .lp-mode-card, .lp-lift";
const STEP_MS = 80;
const MAX_STEPS = 6;
const SETTLE_MS = 1300;
// How far a magnetic button moves, in pixels, with the pointer at its edge.
const PULL_X = 6;
const PULL_Y = 4;

const clamp = (value) => Math.max(-1, Math.min(1, value));

// The block's own place in an order: --ri from a stagger group, or an --i written in the markup.
function placeOf(node) {
  const value = node.style.getPropertyValue("--ri") || node.style.getPropertyValue("--i");
  return value === "" ? null : Math.min(Number(value) || 0, MAX_STEPS);
}

function kindOf(node, group) {
  if (group) return group.getAttribute("data-reveal-stagger") || "up";
  if (node.hasAttribute("data-reveal")) return node.getAttribute("data-reveal") || "up";
  return node.classList.contains("lp-reveal-scale") ? "scale" : "up";
}

// A child of a sideways scroller (a carousel) can sit off screen to the side for good, so the scroller reveals
// as one block instead of waiting for it.
function scroller(node) {
  for (let parent = node.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
    const { overflowX } = getComputedStyle(parent);
    if ((overflowX === "auto" || overflowX === "scroll") && parent.scrollWidth > parent.clientWidth) return parent;
  }
  return null;
}

function setupReveals(cleanups) {
  const kinds = new Map();
  for (const group of document.querySelectorAll(STAGGER)) {
    Array.from(group.children).forEach((child, index) => {
      kinds.set(child, kindOf(child, group));
      child.style.setProperty("--ri", String(Math.min(index, MAX_STEPS)));
    });
  }
  for (const node of document.querySelectorAll(REVEAL)) if (!kinds.has(node)) kinds.set(node, kindOf(node));

  for (const node of [...kinds.keys()]) {
    const outer = scroller(node);
    if (outer) {
      kinds.delete(node);
      node.style.removeProperty("--ri");
      kinds.set(outer, "fade");
    }
  }
  // Nested blocks would move twice: keep the outermost.
  const targets = [...kinds.keys()].filter((node) => {
    for (let parent = node.parentElement; parent; parent = parent.parentElement) if (kinds.has(parent)) return false;
    return true;
  });

  // One layout read for the lot, before anything is written.
  const fold = window.innerHeight;
  const waiting = targets.filter((node) => node.getBoundingClientRect().top > fold * 0.96);
  if (!waiting.length) return;

  const timers = new Set();
  const settle = (node) => {
    delete node.dataset.revealState;
    node.style.removeProperty("--rd");
    node.style.removeProperty("--rk");
  };
  const show = (node, order) => {
    const delay = (order + (placeOf(node) ?? 0)) * STEP_MS;
    node.style.setProperty("--rd", `${delay}ms`);
    node.dataset.revealState = "in";
    // Back to the element's own styles once it has settled, so hover transitions are not delayed.
    const id = window.setTimeout(() => {
      timers.delete(id);
      settle(node);
    }, SETTLE_MS + delay);
    timers.add(id);
  };

  const observer = new IntersectionObserver(
    (entries) => {
      const entering = entries.filter((entry) => entry.isIntersecting).map((entry) => entry.target);
      // Blocks that arrive together step in order; one arriving alone shows at once. Children of one stagger
      // group, and blocks with an --i of their own, already carry their order.
      entering.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
      let order = 0;
      for (const node of entering) {
        observer.unobserve(node);
        show(node, placeOf(node) !== null ? 0 : Math.min(order++, MAX_STEPS));
      }
    },
    // A block the page jumps past (a link to #pricing, a fast fling) counts as seen: the root reaches far above.
    { rootMargin: "100000px 0px -10% 0px" }
  );
  for (const node of waiting) {
    node.dataset.reveal ||= kinds.get(node);
    node.dataset.revealState = "wait";
    observer.observe(node);
  }

  cleanups.push(() => {
    observer.disconnect();
    timers.forEach((id) => window.clearTimeout(id));
    waiting.forEach(settle);
  });
}

function setupSteps(cleanups) {
  for (const group of document.querySelectorAll("[data-steps]")) {
    const steps = Array.from(group.querySelectorAll("[data-step]"));
    if (!steps.length) continue;
    const reached = new Set();
    const free = group.dataset.steps === "free";
    const update = () => {
      // In order, a step counts once every step before it has: the line only ever fills from the top.
      let count = 0;
      while (count < steps.length && reached.has(steps[count])) count += 1;
      steps.forEach((step, index) => {
        step.dataset.reached = String(free ? reached.has(step) : index < count);
        step.dataset.current = String(index === count - 1);
      });
      group.style.setProperty("--reached", String(count));
      // Live only from the first answer, so steps already on screen never blink to unlit and back.
      group.dataset.stepsLive = "";
    };
    // A step is reached once its top passes the reading line, 58% down the screen; scrolling back up un-reaches it.
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) reached.add(entry.target);
          else reached.delete(entry.target);
        }
        update();
      },
      { rootMargin: "100000px 0px -42% 0px" }
    );
    group.style.setProperty("--steps", String(steps.length));
    steps.forEach((step) => observer.observe(step));
    cleanups.push(() => {
      observer.disconnect();
      delete group.dataset.stepsLive;
      group.style.removeProperty("--reached");
      steps.forEach((step) => {
        delete step.dataset.reached;
        delete step.dataset.current;
      });
    });
  }
}

function setupParallax(cleanups) {
  const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
  for (const stage of document.querySelectorAll("[data-parallax]")) {
    let frame = 0;
    let last = null;
    let visible = false;
    const apply = () => {
      frame = 0;
      if (!last) return;
      const rect = stage.getBoundingClientRect();
      const x = Math.max(-1, Math.min(1, ((last.clientX - rect.left) / rect.width) * 2 - 1));
      const y = Math.max(-1, Math.min(1, ((last.clientY - rect.top) / rect.height) * 2 - 1));
      stage.style.setProperty("--px", x.toFixed(3));
      stage.style.setProperty("--py", y.toFixed(3));
    };
    const onMove = (event) => {
      if (!fine.matches || !visible) return;
      last = event;
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const onLeave = () => {
      last = null;
      stage.style.setProperty("--px", "0");
      stage.style.setProperty("--py", "0");
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (!visible) onLeave();
    });
    observer.observe(stage);
    stage.addEventListener("pointermove", onMove, { passive: true });
    stage.addEventListener("pointerleave", onLeave);
    cleanups.push(() => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      stage.removeEventListener("pointermove", onMove);
      stage.removeEventListener("pointerleave", onLeave);
      onLeave();
    });
  }
}

// Pointer effects on single elements (magnets, tilts). Each element reads its box and writes its custom
// properties once per animation frame at most, reading before writing, and only for a mouse or a pen on a screen
// that can hover: touch never sees them.
function follow(cleanups, nodes, { attribute, enter, move, leave }) {
  const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
  for (const node of nodes) {
    const had = node.hasAttribute(attribute);
    if (!had) node.setAttribute(attribute, "");
    let frame = 0;
    let last = null;
    const apply = () => {
      frame = 0;
      if (last) move(node, last);
    };
    const onMove = (event) => {
      if (event.pointerType === "touch" || !fine.matches) return;
      if (!last) enter?.(node);
      last = event;
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const onLeave = () => {
      last = null;
      cancelAnimationFrame(frame);
      frame = 0;
      leave(node);
    };
    node.addEventListener("pointermove", onMove, { passive: true });
    node.addEventListener("pointerleave", onLeave);
    cleanups.push(() => {
      node.removeEventListener("pointermove", onMove);
      node.removeEventListener("pointerleave", onLeave);
      onLeave();
      if (!had) node.removeAttribute(attribute);
    });
  }
}

// Primary calls to action lean towards the pointer. The pull is subtracted back out of the measured box, so the
// button's own movement never feeds into the next frame.
function setupMagnets(cleanups) {
  const pulls = new WeakMap();
  follow(cleanups, document.querySelectorAll(MAGNET), {
    attribute: "data-magnet",
    move(node, event) {
      const [px, py] = pulls.get(node) ?? [0, 0];
      const rect = node.getBoundingClientRect();
      const x = clamp((event.clientX - (rect.left - px + rect.width / 2)) / (rect.width / 2)) * PULL_X;
      const y = clamp((event.clientY - (rect.top - py + rect.height / 2)) / (rect.height / 2)) * PULL_Y;
      pulls.set(node, [x, y]);
      node.style.setProperty("--mx", x.toFixed(2));
      node.style.setProperty("--my", y.toFixed(2));
    },
    leave(node) {
      pulls.delete(node);
      node.style.removeProperty("--mx");
      node.style.removeProperty("--my");
    },
  });
}

// Feature cards tip a couple of degrees towards the pointer. The tilt turns about the card's centre, which stays
// put, so the box measured while tilted still gives the right centre; the untilted size gives the scale. A card
// still revealing is left alone, so the two transforms never meet.
function setupTilt(cleanups) {
  follow(cleanups, document.querySelectorAll(TILT), {
    attribute: "data-tilt",
    move(node, event) {
      if (node.dataset.revealState) return;
      const rect = node.getBoundingClientRect();
      const x = clamp((event.clientX - (rect.left + rect.width / 2)) / (node.offsetWidth / 2 || 1));
      const y = clamp((event.clientY - (rect.top + rect.height / 2)) / (node.offsetHeight / 2 || 1));
      node.style.setProperty("--tx", x.toFixed(3));
      node.style.setProperty("--ty", y.toFixed(3));
      node.dataset.tilt = "on";
    },
    leave(node) {
      node.dataset.tilt = "";
      node.style.removeProperty("--tx");
      node.style.removeProperty("--ty");
    },
  });
}

// Section joins: a band still below the screen keeps its top hairline dark until it arrives.
function setupBands(cleanups) {
  const fold = window.innerHeight;
  const bands = Array.from(document.querySelectorAll("[data-band]")).filter((band) => band.getBoundingClientRect().top > fold * 0.9);
  if (!bands.length) return;
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        entry.target.dataset.band = "in";
      }
    },
    { rootMargin: "100000px 0px -18% 0px" }
  );
  for (const band of bands) {
    band.dataset.band = "wait";
    observer.observe(band);
  }
  cleanups.push(() => {
    observer.disconnect();
    bands.forEach((band) => (band.dataset.band = ""));
  });
}

export default function Motion() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const cleanups = [];
    setupReveals(cleanups);
    setupBands(cleanups);
    setupSteps(cleanups);
    setupParallax(cleanups);
    setupMagnets(cleanups);
    setupTilt(cleanups);
    return () => cleanups.forEach((cleanup) => cleanup());
  }, []);

  return null;
}
