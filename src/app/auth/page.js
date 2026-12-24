import { Suspense } from "react";

import DashProvider from "@/components/i18n/DashProvider";
import { getBilingualLang } from "@/lib/i18n-server";
import SignInClient from "./SignInClient";

// Signing in is part of the public site, and its words are in English and Polish.
export default async function AuthPage() {
  return (
    <DashProvider lang={await getBilingualLang()}>
      <Suspense fallback={null}>
        <SignInClient />
      </Suspense>
    </DashProvider>
  );
}
