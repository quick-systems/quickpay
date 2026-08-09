"use client";

import { useCallback, useRef } from "react";

export default function Spotlight({ as: Tag = "div", className = "", children, ...props }) {
  const ref = useRef(null);

  const onMouseMove = useCallback((event) => {
    const node = ref.current;
    if (!node) return;

    const rect = node.getBoundingClientRect();
    node.style.setProperty("--x", `${event.clientX - rect.left}px`);
    node.style.setProperty("--y", `${event.clientY - rect.top}px`);
  }, []);

  return (
    <Tag ref={ref} onMouseMove={onMouseMove} className={`spotlight ${className}`} {...props}>
      {children}
    </Tag>
  );
}
