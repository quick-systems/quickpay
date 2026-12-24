export const surfaceClass = "bg-qp-surface";

export const panelClass = `rounded-qp-panel border border-qp-line ${surfaceClass}`;

export const labelClass = "qp-label";

export const focusRing =
  "outline-none focus-visible:ring-2 focus-visible:ring-qp-accent/60 focus-visible:ring-offset-2 focus-visible:ring-offset-black";

const BUTTON_BASE =
  "inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap font-[var(--qp-button-weight)] transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50";

const BUTTON_VARIANTS = {
  primary: "bg-qp-accent-strong text-white hover:bg-qp-accent-hover",
  secondary: "border border-qp-line bg-white/5 text-white/80 hover:border-qp-accent/40 hover:text-white in-[.qp-dash]:border-white/15 in-[.qp-dash]:text-qp-text",
  ghost: "text-qp-text-2 hover:bg-white/5 hover:text-white",
  danger: "bg-red-500 text-white hover:bg-red-600 in-[.qp-dash]:bg-red-600 in-[.qp-dash]:hover:bg-red-700",
  dangerGhost: "border border-qp-line text-qp-text-2 hover:border-red-500/40 hover:text-red-400",
};

const BUTTON_SIZES = {
  sm: "min-h-[var(--qp-hit-sm)] rounded-qp-small px-3 py-1.5 text-qp-hint",
  md: "min-h-[var(--qp-hit-md)] rounded-qp-control px-4 py-2 text-sm",
  lg: "rounded-qp-control px-6 py-3 text-sm",
};

export function buttonClass(variant = "secondary", size = "md") {
  return `${BUTTON_BASE} ${focusRing} ${BUTTON_SIZES[size] ?? BUTTON_SIZES.md} ${BUTTON_VARIANTS[variant] ?? BUTTON_VARIANTS.secondary}`;
}

export const inputClass =
  "w-full min-w-0 rounded-qp-control border border-qp-line bg-white/5 px-4 py-2.5 text-sm font-medium text-white outline-none transition-colors duration-200 placeholder:text-qp-placeholder hover:border-white/20 focus:border-qp-accent/60 focus:bg-white/[0.07] focus-visible:ring-2 focus-visible:ring-qp-accent/25 disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-red-500/50";

const ICON_BUTTON_BASE =
  "flex h-[var(--qp-hit-icon)] w-[var(--qp-hit-icon)] shrink-0 cursor-pointer items-center justify-center rounded-qp-small text-qp-text-3 outline-none transition-colors duration-200 hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-qp-accent/60 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent";

export const iconButtonClass = `${ICON_BUTTON_BASE} hover:text-white`;

export const dangerIconButtonClass = `${ICON_BUTTON_BASE} hover:text-red-400 disabled:hover:text-qp-text-3`;

export const tableHeadClass = "qp-label";

export const segmentGroupClass = "flex gap-1 rounded-qp-control border border-qp-line bg-white/5 p-1";

export function segmentClass(active) {
  return `flex cursor-pointer min-h-[var(--qp-hit-sm)] items-center justify-center gap-1.5 rounded-qp-small px-3 py-1.5 text-qp-hint font-bold in-[.qp-dash]:font-semibold outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-qp-accent/60 disabled:cursor-not-allowed disabled:opacity-50 ${
    active ? "bg-white/10 text-white" : "text-qp-text-3 hover:text-white in-[.qp-dash]:text-qp-text-2 in-[.qp-dash]:hover:text-white"
  }`;
}

export const textLinkClass =
  "rounded font-bold text-qp-accent-text in-[.qp-dash]:font-semibold underline decoration-qp-accent/30 underline-offset-4 outline-none transition-colors duration-200 hover:text-white hover:decoration-white/40 focus-visible:ring-2 focus-visible:ring-qp-accent/50";

export function choiceClass(active) {
  return `flex w-full cursor-pointer items-center rounded-qp-control border text-left transition-[border-color,background-color,color,transform] duration-200 disabled:cursor-not-allowed disabled:opacity-60 ${focusRing} ${
    active
      ? "border-qp-accent/60 bg-qp-accent-strong/20 text-white"
      : "border-qp-line bg-white/5 text-white/65 in-[.qp-dash]:text-qp-text-2 hover:-translate-y-px hover:border-qp-accent/30 hover:text-white in-[.qp-dash]:hover:text-white motion-reduce:hover:translate-y-0"
  }`;
}
