"use client";

import AffiliateSetup from "@/components/dash/setup/AffiliateSetup";
import { useSetup } from "@/components/dash/setup/useSetup";

export default function AffiliateSetupHost({ places, cookieDays }) {
  const { open, close } = useSetup("affiliate");
  return open ? <AffiliateSetup places={places} cookieDays={cookieDays} onClose={close} /> : null;
}
