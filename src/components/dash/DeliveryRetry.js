"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { useToast } from "@/components/ToastContext";
import { Button } from "@/components/ui/controls";
import { useT } from "@/components/i18n/I18nProvider";

// "retry" sends a waiting or failed delivery again; "replay" sends a settled one (delivered too) again on purpose.
export default function DeliveryRetry({ websiteId, deliveryId, mode = "retry" }) {
  const t = useT();
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);

  async function retry() {
    setBusy(true);
    try {
      const res = await fetch(`/api/websites/${encodeURIComponent(websiteId)}/deliveries/${encodeURIComponent(deliveryId)}/${mode === "replay" ? "replay" : "retry"}`, { method: "POST" });
      const data = await res.json().catch(() => ({ error: true }));
      if (data.error) toast(t("Could not send it again"), t.api(data.message, "Try again in a moment."), { type: "error" });
      else if (data.delivered) toast(t("Delivered"), t("Your endpoint answered with {status}.", { status: data.status }), { type: "success" });
      else toast(t("Still failing"), data.status ? t("Your endpoint answered with {status}.", { status: data.status }) : t("Your endpoint did not answer in time."), { type: "error" });
      router.refresh();
    } catch {
      toast(t("Could not send it again"), t("Check your connection and try again."), { type: "error" });
    }
    setBusy(false);
  }

  return (
    <Button size="sm" busy={busy} onClick={retry}>
      {mode === "replay" ? t("Replay") : t("Send again")}
    </Button>
  );
}
