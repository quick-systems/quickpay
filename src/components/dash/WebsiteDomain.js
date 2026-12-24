"use client";

import { useState } from "react";

import { useToast } from "@/components/ToastContext";
import { Badge, Button, CopyButton } from "@/components/ui/controls";
import { Panel } from "@/components/dash/ui";
import { useT } from "@/components/i18n/I18nProvider";


function reasonText(t, reason) {
  if (reason === "not_found") return t("No TXT record was found at that name yet. DNS changes can take a few minutes, sometimes longer.");
  if (reason === "mismatch") return t("A TXT record is there, but not with this value. Check that the whole value was copied.");
  if (reason === "not_verifiable") return t("This address cannot be verified. Change it to your website's domain in Settings.");
  return t("Could not look up the domain right now. Try again in a minute.");
}

// The DNS TXT record that proves the seller controls the website's domain; checkout buttons sell only once it is found.
export default function WebsiteDomain({ websiteId, initial }) {
  const t = useT();
  const { toast } = useToast();
  const [state, setState] = useState(initial);
  const [checking, setChecking] = useState(false);
  const [problem, setProblem] = useState(null);

  const check = async () => {
    if (checking) return;
    setChecking(true);
    setProblem(null);
    try {
      const res = await fetch(`/api/websites/${encodeURIComponent(websiteId)}/domain`, { method: "POST" });
      const data = await res.json().catch(() => ({ error: true }));
      if (data.error) {
        setProblem(t.api(data.message, "Could not check the domain. Try again."));
      } else {
        setState({ verified: data.verified, verifiedAt: data.verifiedAt, record: data.record });
        if (data.checked) toast(t("Domain verified"), t("Checkout buttons on this website can take payments."), { type: "success" });
        else setProblem(reasonText(t, data.reason));
      }
    } catch {
      setProblem(t("Could not reach quickpay. Check your connection and try again."));
    }
    setChecking(false);
  };

  const record = state.record;
  return (
    <Panel
      id="website-domain"
      title={t("Domain verification")}
      description={
        state.verified
          ? t("Your domain is verified. If you move it to other DNS, keep this record so you can check it again.")
          : t("Add this TXT record at your DNS provider, then check it. Checkout buttons on this website take payments only after that. Product pages work either way.")
      }
      actions={<Badge tone={state.verified ? "success" : "warning"} dot>{state.verified ? t("Verified") : t("Not verified")}</Badge>}
    >
      {record && (
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="font-semibold text-qp-text-2">{t("Type")}</dt>
          <dd className="font-mono text-qp-text">{record.type}</dd>
          <dt className="font-semibold text-qp-text-2">{t("Name")}</dt>
          <dd className="flex min-w-0 items-center gap-2">
            <span className="min-w-0 break-all font-mono text-qp-text">{record.name}</span>
            <CopyButton value={record.name} label={t("Copy name")} />
          </dd>
          <dt className="font-semibold text-qp-text-2">{t("Value")}</dt>
          <dd className="flex min-w-0 items-center gap-2">
            <span className="min-w-0 break-all font-mono text-qp-text">{record.value}</span>
            <CopyButton value={record.value} label={t("Copy value")} />
          </dd>
        </dl>
      )}
      {problem && (
        <p role="alert" className="mt-4 text-sm font-medium text-amber-300">
          {problem}
        </p>
      )}
      <div className="mt-4">
        <Button onClick={check} busy={checking}>
          {state.verified ? t("Check again") : t("Check record")}
        </Button>
      </div>
    </Panel>
  );
}
