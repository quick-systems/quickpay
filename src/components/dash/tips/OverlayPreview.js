"use client";

import { useEffect, useRef, useState } from "react";

// Shows an overlay at its real size, scaled down to the panel, over a stand-in for a stream frame.
export default function OverlayPreview({ src, width, height, title }) {
  const box = useRef(null);
  const [scale, setScale] = useState(0);

  useEffect(() => {
    const node = box.current;
    if (!node) return undefined;
    const measure = () => setScale(node.clientWidth / width);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [width]);

  return (
    <div
      ref={box}
      className="relative w-full overflow-hidden rounded-xl border border-white/10"
      style={{
        aspectRatio: `${width} / ${height}`,
        background:
          "radial-gradient(80% 120% at 85% 10%, rgba(97,26,168,.35), transparent 60%), radial-gradient(70% 90% at 10% 100%, rgba(45,212,167,.12), transparent 60%), linear-gradient(135deg, #17141d, #0b0b0e)",
      }}
    >
      {scale > 0 && (
        <iframe
          src={src}
          title={title}
          width={width}
          height={height}
          tabIndex={-1}
          aria-hidden="true"
          className="pointer-events-none absolute left-0 top-0 origin-top-left border-0"
          style={{ transform: `scale(${scale})`, colorScheme: "normal", background: "transparent" }}
        />
      )}
      <span className="absolute right-2 top-2 rounded-md bg-black/60 px-1.5 py-0.5 font-mono text-[10px] tracking-[0.15em] text-white/60">
        {width}×{height}
      </span>
    </div>
  );
}
