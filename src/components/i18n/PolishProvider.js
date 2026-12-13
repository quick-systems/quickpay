"use client";

import { I18nProvider } from "@/components/i18n/I18nProvider";
import { PL_API, PL_MESSAGES } from "@/content/i18n/pl";

export default function PolishProvider({ children }) {
  return (
    <I18nProvider lang="pl" messages={PL_MESSAGES} api={PL_API}>
      {children}
    </I18nProvider>
  );
}
