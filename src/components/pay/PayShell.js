import BuyerLanguage from "@/components/pay/BuyerLanguage";
import { htmlLang } from "@/lib/locales";

const MOTION_CSS = `
@keyframes qpPayRise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
@keyframes qpPayPop { from { opacity: 0; transform: scale(0.82); } 70% { opacity: 1; transform: scale(1.04); } to { opacity: 1; transform: scale(1); } }
@keyframes qpPayDraw { to { stroke-dashoffset: 0; } }
@keyframes qpPayFill { from { transform: scaleX(0); } to { transform: scaleX(1); } }
@keyframes qpPayOrbit { to { transform: rotate(1turn); } }
@keyframes qpPayPulse { 0%, 100% { opacity: 0.35; } 50% { opacity: 0.8; } }
.qp-pay-rise { animation: qpPayRise 0.45s cubic-bezier(0.2, 0.8, 0.2, 1) both; }
.qp-pay-pop { animation: qpPayPop 0.5s cubic-bezier(0.2, 0.8, 0.2, 1) both; }
.qp-pay-ring { stroke-dasharray: 1; stroke-dashoffset: 1; animation: qpPayDraw 0.6s ease-out 0.15s forwards; }
.qp-pay-check { stroke-dasharray: 1; stroke-dashoffset: 1; animation: qpPayDraw 0.35s ease-out 0.65s forwards; }
.qp-pay-fill { transform-origin: left center; animation: qpPayFill var(--qp-pay-duration, 1.4s) cubic-bezier(0.45, 0, 0.2, 1) forwards; }
.qp-pay-ring-arc {
  background: conic-gradient(from 0deg, transparent 0 35%, #b66dff);
  -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 3px), #000 0);
  mask: radial-gradient(farthest-side, transparent calc(100% - 3px), #000 0);
}
.qp-pay-orbit { animation: qpPayOrbit 1.2s linear infinite; }
.qp-pay-pulse { animation: qpPayPulse 1.6s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) {
  .qp-pay-rise, .qp-pay-pop, .qp-pay-orbit, .qp-pay-pulse { animation: none; }
  .qp-pay-ring, .qp-pay-check { animation: none; stroke-dashoffset: 0; }
  .qp-pay-fill { animation: none; transform: scaleX(1); opacity: 0.5; }
}
`;

// `locale` is the language the page is written in, one of quickpay's 19; the corner picker offers the others.
export default function PayShell({ children, locale }) {
  return (
    <main lang={htmlLang(locale)} className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-[#050008] px-4 py-12">
      <style>{MOTION_CSS}</style>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 h-[520px] w-[520px] max-w-[140vw] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#611aa8]/20 blur-[120px]"
      />
      <BuyerLanguage value={locale} className="absolute right-4 top-4 z-10" />

      <div className="qp-pay-rise relative w-full max-w-md rounded-2xl border border-white/10 bg-[#0d0a12] px-5 py-8 text-center sm:px-10 sm:py-10">
        {children}
      </div>

      <p className="relative mt-8 font-mono text-[10px] tracking-[0.3em] text-white/25">POWERED BY QUICKPAY</p>
    </main>
  );
}

export function LockIcon({ className = "h-3.5 w-3.5" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export const primaryLinkClass =
  "inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#611aa8] px-4 py-3 text-sm font-bold text-white outline-none transition-colors duration-200 hover:bg-[#7a2bcc] focus-visible:ring-2 focus-visible:ring-[#b66dff]/60";

export const secondaryLinkClass =
  "inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm font-bold text-white/80 outline-none transition-colors duration-200 hover:border-[#b66dff]/40 hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/40";

export function discordUrl(guildId) {
  return typeof guildId === "string" && /^\d{5,25}$/.test(guildId)
    ? `https://discord.com/channels/${guildId}`
    : "https://discord.com/app";
}
