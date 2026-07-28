import { Suspense } from "react";

import SignInClient from "./SignInClient";

export default function AuthPage() {
  return (
    <Suspense fallback={null}>
      <SignInClient />
    </Suspense>
  );
}
