const ICONS = {
  overview: "M3 10.5 10 4l7 6.5V16a1 1 0 0 1-1 1h-3.5v-4.5h-5V17H4a1 1 0 0 1-1-1v-5.5Z",
  sales: "M5 3h10v14l-2.5-1.5L10 17l-2.5-1.5L5 17V3Zm3 4h4m-4 3h4",
  payouts: "M3 8h14M4 8v7m4-7v7m4-7v7m4-7v7M2.5 17.5h15M10 2.5 17 6H3l7-3.5Z",
  guilds: "M4 4h12a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm0 7h12a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1Zm2-4.5h.01M6 13.5h.01",
  websites: "M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm-7-7h14M10 3c2 2.2 2.8 4.5 2.8 7S12 14.8 10 17M10 3C8 5.2 7.2 7.5 7.2 10S8 14.8 10 17",
  tips: "M10 16.5s-6-3.6-6-8.2A3.3 3.3 0 0 1 10 6.4a3.3 3.3 0 0 1 6 1.9c0 4.6-6 8.2-6 8.2Z",
  affiliates: "M8 12a3 3 0 0 1 0-4.2l2.3-2.3a3 3 0 0 1 4.2 4.2l-1.2 1.2M12 8a3 3 0 0 1 0 4.2l-2.3 2.3a3 3 0 0 1-4.2-4.2l1.2-1.2",
  account: "M10 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-6.5 7.5c.6-3.2 3.2-5 6.5-5s5.9 1.8 6.5 5",
  customers: "M3 5h14v10H3V5Zm4.5 5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM5 13c.3-1.3 1.2-2 2.5-2s2.2.7 2.5 2m2.5-5H15m-2.5 3H15",
  team: "M7 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm6.5 0a2.5 2.5 0 1 0 0-5M1.5 17c0-3 2.5-5 5.5-5s5.5 2 5.5 5m1-5c2.4.2 4.5 2 4.5 5",
  developers: "M7 6 3 10l4 4M13 6l4 4-4 4",
  usage: "M3.9 15a7 7 0 1 1 12.2 0M10 11.5l3-3.5",
  menu: "M3 6h14M3 10h14M3 14h14",
  close: "M5 5l10 10M15 5 5 15",
  signOut: "M12 4H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h7M9 10h8m0 0-3-3m3 3-3 3",
};

// Made of points alone, so they need a wider stroke to read as strongly as the outlines beside them.
const DOTS = { more: "M4 10h.01M10 10h.01M16 10h.01" };

export default function NavIcon({ name, className = "h-[18px] w-[18px]" }) {
  return (
    <svg viewBox="0 0 20 20" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {DOTS[name] ? <path d={DOTS[name]} strokeWidth="3.6" /> : <path d={ICONS[name]} />}
    </svg>
  );
}
