"use client";

import { useRef } from "react";
import Link from "next/link";

import { ArrowIcon } from "@/components/home/ui";

const EASE = "cubic-bezier(0.16, 1, 0.3, 1)";
const OPEN_MS = 420;
const CLOSE_MS = 300;

/** The chevron turns while its own <details> is open, and already turns back while it closes. */
export function Chevron({ className = "" }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`h-4 w-4 shrink-0 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none [details[open]:not([data-closing])>summary_&]:rotate-180 ${className}`}
    >
      <path d="m4 6 4 4 4-4" />
    </svg>
  );
}

/**
 * A native <details> that opens and closes with a height and opacity animation. Without scripts, or with reduced
 * motion, the browser toggles it the plain way, so the content is always reachable. While it closes it keeps the
 * open attribute until the animation ends, and data-closing turns the chevron back right away.
 */
export function AnimatedDetails({ summary, children, id, className = "", summaryClassName = "", bodyClassName = "" }) {
  const own = useRef(null);
  const body = useRef(null);
  const running = useRef(null);

  const onClick = (event) => {
    const details = own.current;
    const panel = body.current;
    if (!details || !panel || typeof panel.animate !== "function") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    event.preventDefault();

    const closing = details.open && !details.hasAttribute("data-closing");
    // Start from the height on screen now, so a click in the middle of an animation turns it around smoothly.
    const from = details.open ? panel.getBoundingClientRect().height : 0;
    running.current?.cancel();

    if (closing) {
      details.setAttribute("data-closing", "");
      const animation = panel.animate(
        [
          { height: `${from}px`, opacity: 1 },
          { height: "0px", opacity: 0 },
        ],
        { duration: CLOSE_MS, easing: EASE }
      );
      running.current = animation;
      animation.onfinish = () => {
        details.removeAttribute("data-closing");
        details.open = false;
        running.current = null;
      };
      return;
    }

    details.removeAttribute("data-closing");
    details.open = true;
    const to = panel.getBoundingClientRect().height;
    const animation = panel.animate(
      [
        { height: `${from}px`, opacity: to > 0 ? Math.min(1, from / to) : 0 },
        { height: `${to}px`, opacity: 1 },
      ],
      { duration: OPEN_MS, easing: EASE }
    );
    running.current = animation;
    animation.onfinish = () => {
      running.current = null;
    };
  };

  // Find in page, a link to the id or another script can close it without a click: drop any half-run animation so
  // the next opening starts clean.
  const onToggle = () => {
    const details = own.current;
    if (!details || details.open) return;
    running.current?.cancel();
    running.current = null;
    details.removeAttribute("data-closing");
  };

  return (
    <details ref={own} id={id} onToggle={onToggle} className={`group ${className}`}>
      <summary
        onClick={onClick}
        className={`flex cursor-pointer list-none items-center justify-between gap-4 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#b66dff]/60 [&::-webkit-details-marker]:hidden ${summaryClassName}`}
      >
        {summary}
        <Chevron className="text-white/45 group-hover:text-white/80" />
      </summary>
      <div ref={body} className="overflow-hidden">
        <div className={bodyClassName}>{children}</div>
      </div>
    </details>
  );
}

/** The homepage FAQ: questions and plain text answers, each with a link to the docs page that goes deeper. */
export default function FaqList({ items, moreLabel }) {
  return (
    <div className="mx-auto max-w-3xl divide-y divide-white/[0.07] overflow-hidden rounded-[1.75rem] border border-white/[0.08] bg-[#09090c]">
      {items.map((item) => (
        <AnimatedDetails
          key={item.id}
          id={`faq-${item.id}`}
          summary={<span className="text-[15px] font-semibold leading-snug text-white sm:text-base">{item.question}</span>}
          summaryClassName="px-5 py-5 transition-colors duration-200 hover:bg-white/[0.02] sm:px-7"
          bodyClassName="px-5 pb-6 sm:px-7"
        >
          <p className="max-w-2xl text-[14.5px] leading-relaxed text-white/60">{item.answer}</p>
          {item.href && (
            <Link href={item.href} className="lp-link mt-3 inline-flex items-center gap-1.5 text-[13.5px]">
              {moreLabel}
              <ArrowIcon />
            </Link>
          )}
        </AnimatedDetails>
      ))}
    </div>
  );
}
