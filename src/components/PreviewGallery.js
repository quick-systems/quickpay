"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";

import PaletteSwatches from "@/components/PaletteSwatches";
import { isPortrait, nextIndex } from "@/lib/gallery";

const LIVE_WIDTH = 1440;
const LIVE_HEIGHT = 900;

function Shot({ item, alt, eager, sizes, className = "" }) {
  const [state, setState] = useState("loading");
  if (!item) return null;
  const portrait = isPortrait(item);
  return (
    <>
      {state === "loading" && <span aria-hidden="true" className="skeleton absolute inset-0 rounded-none" />}
      {state === "error" ? (
        <span className="absolute inset-0 flex items-center justify-center px-4 text-center text-xs font-medium text-white/30">Preview could not be loaded</span>
      ) : (
        <Image
          unoptimized
          fill
          src={item.url}
          alt={alt}
          sizes={sizes}
          loading={eager ? "eager" : "lazy"}
          draggable={false}
          onLoad={() => setState("ready")}
          onError={() => setState("error")}
          className={`transition-opacity duration-300 motion-reduce:transition-none ${portrait ? "object-contain" : "object-cover object-top"} ${
            state === "ready" ? "opacity-100" : "opacity-0"
          } ${className}`}
        />
      )}
    </>
  );
}

export function PreviewImage({ item, alt, eager = false, sizes = "(min-width: 1024px) 40vw, 100vw", className = "", frameClassName = "" }) {
  return (
    <div className={`relative aspect-[16/10] w-full overflow-hidden bg-white/[0.03] ${frameClassName}`}>
      {item ? (
        <Shot key={item.url} item={item} alt={alt} eager={eager} sizes={sizes} className={className} />
      ) : (
        <span className="absolute inset-0 flex items-center justify-center text-xs font-medium text-white/25">No preview</span>
      )}
    </div>
  );
}

function LiveFrame({ src, title }) {
  const box = useRef(null);
  const [scale, setScale] = useState(0);
  useEffect(() => {
    const node = box.current;
    if (!node) return undefined;
    const measure = () => setScale(node.clientWidth / LIVE_WIDTH);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={box} className="relative aspect-[16/10] w-full overflow-hidden bg-white/[0.03]">
      <span aria-hidden="true" className="skeleton absolute inset-0 rounded-none" />
      {scale > 0 && (
        <iframe
          src={src}
          title={title}
          loading="lazy"
          tabIndex={-1}
          referrerPolicy="no-referrer"
          sandbox="allow-scripts allow-same-origin"
          className="pointer-events-none absolute left-0 top-0 origin-top-left border-0"
          style={{ width: LIVE_WIDTH, height: LIVE_HEIGHT, transform: `scale(${scale})` }}
        />
      )}
    </div>
  );
}

export default function PreviewGallery({
  scenes,
  name,
  index: controlled,
  onIndexChange,
  eager = true,
  accent = "border-purple-500",
  className = "",
  palettes = [],
  palette = "default",
  onPaletteChange,
  paletteCover = null,
  liveHref = null,
}) {
  const [own, setOwn] = useState(0);
  const list = Array.isArray(scenes) ? scenes : [];
  const raw = Number.isInteger(controlled) ? controlled : own;
  const index = list.length ? Math.min(Math.max(raw, 0), list.length - 1) : 0;
  const thumbs = useRef([]);
  const labelId = useId();
  const paletteName = palettes.find((item) => item.id === palette)?.name ?? null;
  const showPalette = index === 0 && palette !== "default" && palettes.length > 1;
  const current = showPalette && paletteCover ? paletteCover : list[index] ?? null;
  const showLive = showPalette && !paletteCover && Boolean(liveHref);

  const select = (next, focus = false) => {
    if (!Number.isInteger(next) || !list.length) return;
    setOwn(next);
    onIndexChange?.(next);
    if (focus) requestAnimationFrame(() => thumbs.current[next]?.focus());
  };

  const onKeyDown = (event) => {
    if (event.target?.closest?.("[role=radiogroup]")) return;
    const next = nextIndex(index, list.length, event.key);
    if (next === null) return;
    event.preventDefault();
    select(next, true);
  };

  const switcher = palettes.length > 1 && onPaletteChange ? (
    <PaletteSwatches palettes={palettes} value={palette} onChange={(id) => {
      onPaletteChange(id);
      if (index !== 0) select(0);
    }} className="mt-3" />
  ) : null;

  const live = liveHref ? (
    <a
      href={liveHref}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 text-xs font-bold text-white/80 transition-colors duration-200 hover:border-purple-500/50 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-400"
    >
      Live preview{paletteName && palette !== "default" ? ` (${paletteName})` : ""}
      <span aria-hidden="true">&#8599;</span>
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  ) : null;

  if (!list.length) {
    return (
      <div className={className}>
        <div className="flex aspect-[16/10] w-full items-center justify-center rounded-xl border border-white/10 bg-white/[0.03]">
          <span className="text-xs font-medium text-white/25">No preview images yet</span>
        </div>
        {(switcher || live) && (
          <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
            {switcher}
            {live}
          </div>
        )}
      </div>
    );
  }

  const label = showPalette ? `${paletteName} palette${paletteCover ? "" : ", live"}` : current?.label;

  return (
    <div role="group" aria-roledescription="carousel" aria-labelledby={labelId} onKeyDown={onKeyDown} className={`min-w-0 ${className}`}>
      <p id={labelId} className="sr-only">
        {name} previews, use the arrow keys to switch scenes
      </p>
      <div className="group relative overflow-hidden rounded-xl border border-white/10">
        {showLive ? (
          <LiveFrame key={liveHref} src={liveHref} title={`${name} live preview, ${paletteName} palette`} />
        ) : (
          <PreviewImage item={current} alt={`${name}: ${label ?? "preview"}`} eager={eager} />
        )}
        {list.length > 1 && (
          <>
            <button
              type="button"
              aria-label="Previous scene"
              onClick={() => select(nextIndex(index, list.length, "ArrowLeft"))}
              className="absolute left-3 top-1/2 flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-black/60 text-sm font-bold text-white opacity-0 backdrop-blur transition-opacity duration-200 hover:bg-black/80 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white group-hover:opacity-100 motion-reduce:transition-none [@media(hover:none)]:opacity-100"
            >
              <span aria-hidden="true">&lsaquo;</span>
            </button>
            <button
              type="button"
              aria-label="Next scene"
              onClick={() => select(nextIndex(index, list.length, "ArrowRight"))}
              className="absolute right-3 top-1/2 flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-black/60 text-sm font-bold text-white opacity-0 backdrop-blur transition-opacity duration-200 hover:bg-black/80 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white group-hover:opacity-100 motion-reduce:transition-none [@media(hover:none)]:opacity-100"
            >
              <span aria-hidden="true">&rsaquo;</span>
            </button>
          </>
        )}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-gradient-to-t from-black/80 to-transparent px-4 pb-3 pt-10">
          <span className="truncate text-xs font-bold text-white" aria-live="polite">
            {label}
          </span>
          <span className="shrink-0 font-mono text-[10px] text-white/60">
            {index + 1} / {list.length}
          </span>
        </div>
      </div>
      {list.length > 1 && (
        <div className="-mx-1 mt-3 flex snap-x gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:thin] sm:mx-0 sm:grid sm:grid-cols-5 sm:overflow-visible sm:px-0 sm:pb-0">
          {list.map((item, position) => (
            <button
              key={item.scene}
              ref={(node) => {
                thumbs.current[position] = node;
              }}
              type="button"
              aria-pressed={position === index}
              aria-label={`Show ${item.label}`}
              title={item.label}
              tabIndex={position === index ? 0 : -1}
              onClick={() => select(position)}
              className={`relative w-28 shrink-0 cursor-pointer snap-start overflow-hidden rounded-lg border transition-[border-color,opacity] duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white motion-reduce:transition-none sm:w-auto ${
                position === index ? `${accent} opacity-100` : "border-white/10 opacity-60 hover:opacity-100"
              }`}
            >
              <PreviewImage item={position === 0 && showPalette && paletteCover ? paletteCover : item} alt="" eager={false} sizes="160px" />
            </button>
          ))}
        </div>
      )}
      {(switcher || live) && (
        <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
          {switcher ?? <span />}
          {live && <div className="mt-3">{live}</div>}
        </div>
      )}
    </div>
  );
}
