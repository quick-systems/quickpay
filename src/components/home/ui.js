import Image from "next/image";

// Presentational pieces shared by the landing page demos. No text of their own: callers pass translated strings.

export function ArrowIcon({ className = "" }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={`lp-arrow h-4 w-4 ${className}`}>
      <path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function CheckIcon({ className = "h-4 w-4" }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path d="M3.5 8.5l3 3 6-7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function LockIcon({ className = "h-3.5 w-3.5" }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <rect x="3.5" y="7" width="9" height="6.5" rx="1.5" stroke="currentColor" strokeWidth="1.4" />
      <path d="M5.5 7V5.2a2.5 2.5 0 015 0V7" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

export function Spinner({ className = "h-4 w-4" }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={`lp-spin ${className}`}>
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2" />
      <path d="M14 8a6 6 0 00-6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** Channel glyphs: simple shapes, not third-party logos. */
export function ChannelIcon({ kind, className = "h-4 w-4" }) {
  if (kind === "discord") {
    return (
      <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
        <path d="M3 4.5C4.2 3.6 5.5 3.2 6.4 3l.4.8h2.4l.4-.8c.9.2 2.2.6 3.4 1.5.9 1.6 1.4 3.6 1.3 6-1 .9-2.2 1.4-3.4 1.6l-.7-1.1M3 4.5c-.9 1.6-1.4 3.6-1.3 6 1 .9 2.2 1.4 3.4 1.6l.7-1.1m0 0c.7.2 1.4.3 2.2.3s1.5-.1 2.2-.3"
          stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
        <circle cx="6" cy="8.2" r="1" fill="currentColor" />
        <circle cx="10" cy="8.2" r="1" fill="currentColor" />
      </svg>
    );
  }
  if (kind === "website") {
    return (
      <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
        <rect x="1.75" y="2.75" width="12.5" height="10.5" rx="2" stroke="currentColor" strokeWidth="1.3" />
        <path d="M1.75 5.75h12.5" stroke="currentColor" strokeWidth="1.3" />
        <circle cx="4" cy="4.25" r=".6" fill="currentColor" />
        <circle cx="5.8" cy="4.25" r=".6" fill="currentColor" />
      </svg>
    );
  }
  if (kind === "page") {
    return (
      <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
        <rect x="4" y="1.75" width="8" height="12.5" rx="1.8" stroke="currentColor" strokeWidth="1.3" />
        <path d="M6.5 11.5h3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === "stripe") {
    return (
      <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
        <rect x="1.75" y="3.25" width="12.5" height="9.5" rx="2" stroke="currentColor" strokeWidth="1.3" />
        <path d="M1.75 6.25h12.5M4.5 10h3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === "bank") {
    return (
      <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
        <path d="M2 6.2L8 2.5l6 3.7M3 6.5v5.5m3.3-5.5v5.5m3.4-5.5v5.5M13 6.5v5.5M2 13.5h12" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (kind === "user") {
    return (
      <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
        <circle cx="8" cy="5.5" r="2.75" stroke="currentColor" strokeWidth="1.3" />
        <path d="M2.75 13.5c.8-2.4 2.8-3.75 5.25-3.75s4.45 1.35 5.25 3.75" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === "bolt") {
    return (
      <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
        <path d="M9 1.75L3.5 9h4l-.5 5.25L12.5 7h-4l.5-5.25z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
      </svg>
    );
  }
  if (kind === "bell") {
    return (
      <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
        <path d="M4 10.5V7a4 4 0 018 0v3.5l1.25 1.5H2.75L4 10.5zM6.5 13.5a1.6 1.6 0 003 0" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
      </svg>
    );
  }
  if (kind === "code") {
    return (
      <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
        <path d="M5.5 4.5L2 8l3.5 3.5M10.5 4.5L14 8l-3.5 3.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return null;
}

export function BrowserChrome({ url, children, className = "", tone = "dark" }) {
  const light = tone === "light";
  return (
    <div className={`overflow-hidden rounded-xl border ${light ? "border-black/10 bg-[#f6f5f9]" : "border-white/10 bg-[#0e0e12]"} ${className}`}>
      <div className={`flex items-center gap-3 border-b px-3 py-2.5 ${light ? "border-black/10 bg-white" : "border-white/[0.07] bg-white/[0.02]"}`}>
        <div className="flex gap-1.5" aria-hidden="true">
          <span className={`h-2.5 w-2.5 rounded-full ${light ? "bg-black/15" : "bg-white/15"}`} />
          <span className={`h-2.5 w-2.5 rounded-full ${light ? "bg-black/15" : "bg-white/15"}`} />
          <span className={`h-2.5 w-2.5 rounded-full ${light ? "bg-black/15" : "bg-white/15"}`} />
        </div>
        <div className={`flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1 font-mono text-[11px] ${light ? "bg-black/[0.04] text-black/50" : "bg-white/[0.04] text-white/40"}`}>
          <LockIcon className="h-3 w-3 shrink-0" />
          <span className="truncate">{url}</span>
        </div>
        <span className="w-10" aria-hidden="true" />
      </div>
      {children}
    </div>
  );
}

/** The quickpay checkout popup in its "Quickpay Night" preset, the default design. */
export function PopupShell({ shop, children, className = "" }) {
  return (
    <div
      className={`overflow-hidden rounded-2xl border border-[#2a2233] bg-[#0d0a12] text-white shadow-[0_30px_80px_-20px_rgba(0,0,0,0.8),0_0_0_1px_rgba(182,109,255,0.08)] ${className}`}
    >
      <div className="flex items-center gap-2.5 border-b border-[#2a2233] px-4 py-3">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-[#b66dff] to-[#611aa8] text-[11px] font-bold">
          {shop.slice(0, 1)}
        </span>
        <span className="text-sm font-semibold">{shop}</span>
      </div>
      {children}
    </div>
  );
}

export function MockField({ children, className = "" }) {
  return <div className={`rounded-lg border border-[#2a2233] bg-[#17121f] px-3 py-2 text-[12px] text-[#a59bb3] ${className}`}>{children}</div>;
}

export function StatusPill({ tone = "green", children }) {
  const tones = {
    green: "border-emerald-400/25 bg-emerald-400/10 text-emerald-300",
    violet: "border-[#b66dff]/30 bg-[#b66dff]/10 text-[#d9c2ff]",
    amber: "border-amber-400/25 bg-amber-400/10 text-amber-200",
    gray: "border-white/10 bg-white/5 text-white/55",
    blue: "border-sky-400/25 bg-sky-400/10 text-sky-200",
  };
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium ${tones[tone] ?? tones.gray}`}>
      {children}
    </span>
  );
}

/** A deterministic, decorative QR-like pattern. */
export function FakeQr({ seed = 7, className = "" }) {
  const size = 21;
  const cells = [];
  let x = seed * 9301 + 49297;
  const finder = (r, c) => {
    const inBox = (r0, c0) => r >= r0 && r < r0 + 7 && c >= c0 && c < c0 + 7;
    const ring = (r0, c0) => {
      const dr = r - r0;
      const dc = c - c0;
      return dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4);
    };
    if (inBox(0, 0)) return ring(0, 0);
    if (inBox(0, size - 7)) return ring(0, size - 7);
    if (inBox(size - 7, 0)) return ring(size - 7, 0);
    return null;
  };
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const fixed = finder(r, c);
      x = (x * 9301 + 49297) % 233280;
      cells.push(fixed ?? x / 233280 > 0.55);
    }
  }
  return (
    <div className={`lp-qr rounded-md bg-white p-1.5 ${className}`} aria-hidden="true">
      {cells.map((on, index) => (
        <span key={index} className={on ? "bg-[#0d0a12]" : ""} />
      ))}
    </div>
  );
}

export function WindowDots() {
  return (
    <div className="flex gap-1.5" aria-hidden="true">
      <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
      <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
      <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
    </div>
  );
}

/** The quickpay bot's avatar for Discord mocks. */
export function BotAvatar({ className = "h-9 w-9" }) {
  return (
    <Image src="/logo.webp" width={36} height={36} alt="" aria-hidden="true" className={`shrink-0 rounded-full bg-black ${className}`} />
  );
}

export function AppTag({ children = "APP" }) {
  return <span className="rounded bg-[#5865f2] px-1 py-px text-[9px] font-bold leading-none text-white">{children}</span>;
}
