"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/controls";
import { Panel } from "@/components/dash/ui";
import { useT } from "@/components/i18n/I18nProvider";

export default function TeamJoin({ token, role, summary, expiresAt }) {
  const t = useT();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function join() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/team/join", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
      const data = await res.json().catch(() => ({ error: true }));
      if (data.error) {
        setError(t.api(data.message, "Try again in a moment."));
        setBusy(false);
        return;
      }
      router.push("/dash");
      router.refresh();
    } catch {
      setError(t("Check your connection and try again."));
      setBusy(false);
    }
  }

  return (
    <Panel label={t("YOUR ROLE")} title={role} description={summary}>
      <p className="mt-4 text-sm text-white/55">
        {t("The invitation works once and expires on {date}. You keep your own quickpay account and can switch between accounts at the top of the dashboard.", {
          date: t.date(expiresAt, { dateStyle: "medium" }),
        })}
      </p>
      {error && (
        <p role="alert" className="mt-3 text-sm font-medium text-red-400">
          {error}
        </p>
      )}
      <div className="mt-5 flex flex-wrap gap-2">
        <Button variant="primary" busy={busy} onClick={join}>
          {t("Join the team")}
        </Button>
        <Button onClick={() => router.push("/dash")} disabled={busy}>
          {t("Not now")}
        </Button>
      </div>
    </Panel>
  );
}
