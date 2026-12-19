"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { useT } from "@/components/i18n/I18nProvider";

/** Moves the dashboard between the user's own account and the teams they are on. */
export default function WorkspaceSwitch({ current, teams, ownLabel }) {
  const t = useT();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  async function choose(sellerId) {
    setError("");
    const response = await fetch("/api/team/workspace", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sellerId: sellerId || null }),
    }).catch(() => null);
    const body = await response?.json().catch(() => null);
    if (!response?.ok || body?.error) {
      setError(body?.message || t("Could not switch. Try again."));
      return;
    }
    startTransition(() => {
      router.push("/dash");
      router.refresh();
    });
  }

  return (
    <label className="flex min-w-0 items-center gap-2 text-xs text-white/55">
      <span className="sr-only">{t("Account to work in")}</span>
      <select
        value={current ?? ""}
        disabled={pending}
        onChange={(event) => choose(event.target.value)}
        aria-describedby={error ? "workspace-error" : undefined}
        className="h-8 max-w-[11rem] cursor-pointer truncate rounded-qp-small border border-qp-line bg-qp-surface px-2 text-xs font-medium text-white outline-none focus-visible:ring-2 focus-visible:ring-qp-accent/60 disabled:opacity-60"
      >
        <option value="">{ownLabel}</option>
        {teams.map((team) => (
          <option key={team.sellerId} value={team.sellerId}>
            {team.sellerName || t("Team account")}
          </option>
        ))}
      </select>
      {error && (
        <span id="workspace-error" role="alert" className="text-amber-200">
          {error}
        </span>
      )}
    </label>
  );
}
