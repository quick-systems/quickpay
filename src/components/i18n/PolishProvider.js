"use client";

import { use } from "react";

import { I18nProvider } from "@/components/i18n/I18nProvider";

let loading = null;
const loadPolish = () => (loading ??= import("@/content/i18n/pl"));

export default function PolishProvider({ children }) {
  const { PL_API, PL_MESSAGES } = use(loadPolish());
  return (
    <I18nProvider lang="pl" messages={PL_MESSAGES} api={PL_API}>
      {children}
    </I18nProvider>
  );
}
