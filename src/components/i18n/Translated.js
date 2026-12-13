"use client";

import { useT } from "@/components/i18n/I18nProvider";

export default function Translated({ text }) {
  return useT()(text);
}
