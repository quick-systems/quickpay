"use client";

import { useState } from "react";

import { labelClass, segmentClass, segmentGroupClass } from "@/components/ui/styles";
import { msg } from "@/lib/i18n";
import { useT } from "@/components/i18n/I18nProvider";

const CHOICES = {
  bg: [
    ["light", msg("Light page")],
    ["dark", msg("Dark page")],
  ],
  device: [
    ["desktop", msg("Desktop")],
    ["mobile", msg("Mobile")],
  ],
};

function Toggle({ label, value, options, onChange }) {
  const t = useT();
  return (
    <div role="radiogroup" aria-label={label} className={segmentGroupClass}>
      {options.map(([key, name]) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={value === key}
          onClick={() => onChange(key)}
          className={segmentClass(value === key)}
        >
          {t(name)}
        </button>
      ))}
    </div>
  );
}

export default function EmbedPreview({ websiteId, buttonId }) {
  const t = useT();
  const [bg, setBg] = useState("light");
  const [device, setDevice] = useState("desktop");
  const src = `/embed-preview?${new URLSearchParams({ website: websiteId, button: buttonId, ...(bg === "dark" ? { bg } : {}) })}`;

  return (
    <div className="mt-4 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className={labelClass}>{t("LIVE PREVIEW")}</p>
        <div className="flex flex-wrap gap-2">
          <Toggle label={t("Page background")} value={bg} options={CHOICES.bg} onChange={setBg} />
          <Toggle label={t("Preview size")} value={device} options={CHOICES.device} onChange={setDevice} />
        </div>
      </div>
      <div className="mt-3 flex justify-center overflow-hidden rounded-qp-control border border-qp-line bg-black/40 p-2">
        <iframe
          key={src}
          title={t("Checkout button preview")}
          src={src}
          loading="lazy"
          className="h-[460px] rounded-qp-small border-0 bg-white transition-[width] duration-300 motion-reduce:transition-none"
          style={{ width: device === "mobile" ? 390 : "100%", maxWidth: "100%" }}
        />
      </div>
      <p className="mt-2 text-xs font-medium text-white/40">
        {t("This runs the same script as your snippet, on a sample page. Clicking the button opens the real popup in test mode, so no payment can be made.")}
      </p>
    </div>
  );
}
