"use client";

import { useCallback, useRef } from "react";

/**
 * Cards that light up under the cursor.
 *
 * The glow is drawn by CSS from two custom properties, so moving the mouse only
 * writes variables rather than triggering React renders.
 */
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
