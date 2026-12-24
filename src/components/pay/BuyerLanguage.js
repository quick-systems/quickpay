"use client";

import { useState } from "react";

import LanguagePicker from "@/components/i18n/LanguagePicker";
import { usePublishBuyerLanguage } from "@/components/pay/buyer-language-store";
import { pickerText } from "@/lib/picker-i18n";

/**
 * The language picker on the pages buyers see. The choice goes into the address as ?lang=, so it lasts through the
 * checkout and a link can be shared in one language; the language saved for quickpay's own site stays as it is.
 * The page loads again, since the checkout button reads its words once.
 *
 * keep  search params to put back, for what the page has already taken out of the address (a finished payment)
 */
export default function BuyerLanguage({ value, keep = null, align, placement, className = "" }) {
  const [picked, setPicked] = useState(null);
  usePublishBuyerLanguage(value);

  const choose = (lang) => {
    setPicked(lang);
    const url = new URL(window.location.href);
    for (const [name, text] of Object.entries(keep ?? {})) url.searchParams.set(name, text);
    url.searchParams.set("lang", lang);
    window.location.replace(url.toString());
  };

  return (
    <div data-buyer-language="" className={className}>
      <LanguagePicker value={picked ?? value} onChange={choose} label={pickerText(value, "language")} lang={value} align={align} placement={placement} />
    </div>
  );
}
