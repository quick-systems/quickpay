"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "@/lib/browser-state";

export default function Reveal({
  children,
  from = "up",
  delay = 0,
  className = "",
  as: Tag = "div",
  ...props
}) {
  const ref = useRef(null);
  const [shown, setShown] = useState(false);
  const reduced = useReducedMotion();

  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setShown(true);
          observer.disconnect();
        }
      },
      { threshold: 0.15, rootMargin: "0px 0px -8% 0px" }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const hidden = {
    up: "translate-y-8",
    down: "-translate-y-8",
    left: "-translate-x-8",
    right: "translate-x-8",
    scale: "scale-95",
  }[from];

  return (
    <Tag
      ref={ref}
      style={{ transitionDelay: shown ? `${delay}ms` : "0ms" }}
      className={`transition-all duration-700 motion-reduce:transition-none ease-[cubic-bezier(0.16,1,0.3,1)] ${
        shown || reduced ? "translate-x-0 translate-y-0 scale-100 opacity-100 blur-0" : `${hidden} opacity-0 blur-[6px]`
      } ${className}`}
      {...props}
    >
      {children}
    </Tag>
  );
}
