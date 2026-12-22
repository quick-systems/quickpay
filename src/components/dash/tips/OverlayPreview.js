"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// Shows an overlay at its real size, scaled down to the panel, over a stand-in for a stream frame. message, when
// given, is posted to the overlay (same origin only) whenever it changes, so unsaved settings show at once.
export default function OverlayPreview({ src, width, height, title, message }) {
  const box = useRef(null);
  const frame = useRef(null);
  const [scale, setScale] = useState(0);
  const text = message ? JSON.stringify(message) : null;

  const post = useCallback(() => {
    if (!text) return;
    frame.current?.contentWindow?.postMessage({ type: "qp-overlay-preview", ...JSON.parse(text) }, window.location.origin);
  }, [text]);

  useEffect(() => {
    post();
  }, [post]);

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
      className="relative w-full overflow-hidden rounded-qp-control border border-qp-line"
      style={{
        aspectRatio: `${width} / ${height}`,
        background:
          "radial-gradient(80% 120% at 85% 10%, rgba(97,26,168,.35), transparent 60%), radial-gradient(70% 90% at 10% 100%, rgba(45,212,167,.12), transparent 60%), linear-gradient(135deg, #17141d, #0b0b0e)",
      }}
    >
      {scale > 0 && (
        <iframe
          ref={frame}
          onLoad={post}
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
    </div>
  );
}
