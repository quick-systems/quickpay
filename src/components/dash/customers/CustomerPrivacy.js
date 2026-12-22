"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button, Field, Notice } from "@/components/ui/controls";
import { inputClass } from "@/components/ui/styles";
import { Panel, linkButtonClass } from "@/components/dash/ui";
import { useToast } from "@/components/ToastContext";
import { useT } from "@/components/i18n/I18nProvider";

const WORD = "erase";

/**
 * Data requests from the customer: download what is held about them, or erase it. Erasing is refused while a role,
 * a subscription or a dispute still needs their details; the server checks that again and asks for the word.
 */
export default function CustomerPrivacy({ customerId, blockers }) {
  const t = useT();
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const blocked = blockers.length > 0;

  async function erase(event) {
    event.preventDefault();
    if (busy || word.trim().toLowerCase() !== WORD) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/customers/${encodeURIComponent(customerId)}/erase`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: word }),
      });
      const data = await response.json().catch(() => ({ error: true }));
      if (data.error) {
        setError(t.api(data.message, "Try again in a moment."));
        setBusy(false);
        return;
      }
      toast(t("Customer erased"), t("Their email, Discord id, names and messages are gone. Amounts stay for your accounting."), { type: "success" });
      router.push("/dash/customers");
      router.refresh();
    } catch {
      setError(t("Check your connection and try again."));
      setBusy(false);
    }
  }

  return (
    <Panel
      id="customer-privacy"
      label={t("PRIVACY")}
      title={t("Data requests")}
      description={t("When this customer asks what you hold about them, or asks you to delete it. Customer data is for running your sales, never for marketing.")}
    >
      <div className="mt-4 flex flex-wrap gap-2">
        <a href={`/api/customers/${encodeURIComponent(customerId)}/data`} download className={linkButtonClass}>
          {t("Download their data (JSON)")}
        </a>
        {!open && (
          <Button variant="danger" onClick={() => setOpen(true)}>
            {t("Erase this customer")}
          </Button>
        )}
      </div>
      {open && (
        <div className="mt-4 flex flex-col gap-3">
          {blocked ? (
            <Notice tone="warning" title={t("This customer cannot be erased yet")}>
              <ul className="flex list-disc flex-col gap-1 pl-4">
                {blockers.map((reason) => (
                  <li key={reason}>{t(reason)}</li>
                ))}
              </ul>
            </Notice>
          ) : (
            <form onSubmit={erase} className="flex flex-col gap-3 rounded-qp-control border border-red-500/30 p-4">
              <p className="text-sm text-white/75">
                {t("Their email, Discord id, supporter names and messages, and your notes about them are removed from your records. Amounts, dates, products and Stripe payment ids stay, because your accounting, refunds and disputes need them. This cannot be undone.")}
              </p>
              <Field label={t("Type erase to confirm")} error={error}>
                {({ id, describedBy }) => (
                  <input id={id} aria-describedby={describedBy} className={inputClass} value={word} onChange={(event) => setWord(event.target.value)} autoComplete="off" disabled={busy} />
                )}
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" variant="danger" busy={busy} disabled={word.trim().toLowerCase() !== WORD}>
                  {t("Erase personal data")}
                </Button>
                <Button onClick={() => setOpen(false)} disabled={busy}>
                  {t("Cancel")}
                </Button>
              </div>
            </form>
          )}
        </div>
      )}
    </Panel>
  );
}
