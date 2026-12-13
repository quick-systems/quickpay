"use client";

import { useState } from "react";

const CHOICES = {
  bg: [
    ["light", "Light page"],
    ["dark", "Dark page"],
  ],
  device: [
    ["desktop", "Desktop"],
    ["mobile", "Mobile"],
  ],
};

function Toggle({ label, value, options, onChange }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-lg border border-white/10 bg-white/[0.03] p-0.5">
      {options.map(([key, name]) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={value === key}
          onClick={() => onChange(key)}
          className={`cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-bold outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-[#b66dff]/60 ${
            value === key ? "bg-white/10 text-white" : "text-white/45 hover:text-white"
          }`}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

export default function EmbedPreview({ websiteId, buttonId }) {
  const [bg, setBg] = useState("light");
  const [device, setDevice] = useState("desktop");
  const src = `/embed-preview?${new URLSearchParams({ website: websiteId, button: buttonId, ...(bg === "dark" ? { bg } : {}) })}`;

  return (
    <div className="mt-4 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-mono text-[10px] tracking-[0.25em] text-white/45">LIVE PREVIEW</p>
        <div className="flex flex-wrap gap-2">
          <Toggle label="Page background" value={bg} options={CHOICES.bg} onChange={setBg} />
          <Toggle label="Preview size" value={device} options={CHOICES.device} onChange={setDevice} />
        </div>
      </div>
      <div className="mt-3 flex justify-center overflow-hidden rounded-xl border border-white/10 bg-[#07050a] p-2">
        <iframe
          key={src}
          title="Checkout button preview"
          src={src}
          loading="lazy"
          className="h-[460px] rounded-lg border-0 bg-white transition-[width] duration-300 motion-reduce:transition-none"
          style={{ width: device === "mobile" ? 390 : "100%", maxWidth: "100%" }}
        />
      </div>
      <p className="mt-2 text-[11px] font-medium text-white/35">
        This runs the same script as your snippet, on a sample page. Clicking the button opens the real popup in test mode, so no payment can be made.
      </p>
    </div>
  );
}
