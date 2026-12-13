export const surfaceClass = "bg-[#0d0d0f]";

export const panelClass = `rounded-2xl border border-white/10 ${surfaceClass}`;

export const labelClass = "font-mono text-[10px] tracking-[0.25em] text-white/45";

export const focusRing =
  "outline-none focus-visible:ring-2 focus-visible:ring-[#b66dff]/60 focus-visible:ring-offset-2 focus-visible:ring-offset-black";

const BUTTON_BASE =
  "inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap font-bold transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50";

const BUTTON_VARIANTS = {
  primary: "bg-[#611aa8] text-white hover:bg-[#7a2bcc]",
  secondary: "border border-white/10 bg-white/5 text-white/80 hover:border-[#b66dff]/40 hover:text-white",
  ghost: "text-white/55 hover:bg-white/5 hover:text-white",
  danger: "bg-red-500 text-white hover:bg-red-600",
  dangerGhost: "border border-white/10 text-white/55 hover:border-red-500/40 hover:text-red-400",
};

const BUTTON_SIZES = {
  sm: "rounded-lg px-3 py-1.5 text-xs",
  md: "rounded-xl px-4 py-2.5 text-sm",
  lg: "rounded-xl px-6 py-3 text-sm",
};

export function buttonClass(variant = "secondary", size = "md") {
  return `${BUTTON_BASE} ${focusRing} ${BUTTON_SIZES[size] ?? BUTTON_SIZES.md} ${BUTTON_VARIANTS[variant] ?? BUTTON_VARIANTS.secondary}`;
}

export const inputClass =
  "w-full min-w-0 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-medium text-white outline-none transition-colors duration-200 placeholder:text-white/25 hover:border-white/20 focus:border-[#b66dff]/60 focus:bg-white/[0.07] focus-visible:ring-2 focus-visible:ring-[#b66dff]/25 disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-red-500/50";

const ICON_BUTTON_BASE =
  "flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-white/45 outline-none transition-colors duration-200 hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-[#b66dff]/60 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent";

export const iconButtonClass = `${ICON_BUTTON_BASE} hover:text-white`;

export const dangerIconButtonClass = `${ICON_BUTTON_BASE} hover:text-red-400 disabled:hover:text-white/45`;

export const tableHeadClass = "font-mono text-[10px] font-medium tracking-[0.2em] text-white/45";

export const segmentGroupClass = "flex max-w-full gap-1 rounded-xl border border-white/10 bg-white/5 p-1";

export function segmentClass(active) {
  return `flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-[#b66dff]/60 disabled:cursor-not-allowed disabled:opacity-50 ${
    active ? "bg-white/10 text-white" : "text-white/45 hover:text-white"
  }`;
}

export const textLinkClass =
  "rounded font-bold text-[#c99bff] underline decoration-[#b66dff]/30 underline-offset-4 outline-none transition-colors duration-200 hover:text-white hover:decoration-white/40 focus-visible:ring-2 focus-visible:ring-[#b66dff]/50";

export function choiceClass(active) {
  return `flex w-full cursor-pointer items-center rounded-xl border text-left transition-[border-color,background-color,color,transform] duration-200 disabled:cursor-not-allowed disabled:opacity-60 ${focusRing} ${
    active
      ? "border-[#b66dff]/60 bg-[#611aa8]/20 text-white"
      : "border-white/10 bg-white/5 text-white/65 hover:-translate-y-px hover:border-[#b66dff]/30 hover:text-white motion-reduce:hover:translate-y-0"
  }`;
}
