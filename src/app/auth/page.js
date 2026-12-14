import { Suspense } from "react";

import { getLang } from "@/lib/i18n-server";
import { I18nProvider } from "@/components/i18n/I18nProvider";
import PolishProvider from "@/components/i18n/PolishProvider";
import SignInClient from "./SignInClient";

export default async function AuthPage() {
  const Provider = (await getLang()) === "pl" ? PolishProvider : I18nProvider;
  return (
    <Provider>
      <Suspense fallback={null}>
        <SignInClient />
      </Suspense>
    </Provider>
  );
}
