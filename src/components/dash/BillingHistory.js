"use client";

import { useCallback, useEffect, useState } from "react";
import { legalFetch } from "@/lib/legal-client";
import { useToast } from "@/components/ToastContext";
import { Skeleton } from "@/components/Skeleton";
import { Badge, Button, EmptyState } from "@/components/ui/controls";
import { buttonClass, labelClass } from "@/components/ui/styles";
import { ErrorState, Panel } from "@/components/dash/ui";
import { useT } from "@/components/i18n/I18nProvider";

const TONE = { paid: "success", open: "warning", void: "neutral", uncollectible: "danger" };

const statusLabels = (t) => ({
  paid: t("invoice::Paid"),
  open: t("invoice::Due"),
  void: t("invoice::Void"),
  uncollectible: t("invoice::Unpaid"),
});

const linkClass = buttonClass("secondary", "sm");

const DOCUMENT_ICON = (
  <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
    <path d="M6 2.5h5.5L15 6v11.5H6a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1Z" strokeLinejoin="round" />
    <path d="M11 2.5V6.5h4M8 10h5M8 13h5" strokeLinecap="round" />
  </svg>
);

function DocumentRow({ title, badge, note, number, created, amount, pdf, url, name }) {
  const t = useT();
  return (
    <li className="qp-rise flex flex-col gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-white">
          <span className="min-w-0 break-words">{title}</span>
          {badge}
        </p>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium">
          {number && <span className="font-mono text-white/35">{number}</span>}
          <time dateTime={new Date(created).toISOString()} className="text-white/45">
            {t.date(created, { dateStyle: "medium", timeZone: "UTC" })}
          </time>
          {note && <span className="text-white/45">{note}</span>}
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <span className="mr-1 text-sm font-bold tabular-nums text-white">{amount}</span>
        {pdf && (
          <a href={pdf} className={linkClass} aria-label={t("Download {name} as PDF", { name })}>
            PDF
          </a>
        )}
        {url && (
          <a href={url} target="_blank" rel="noopener noreferrer" className={linkClass} aria-label={t("Open {name} on Stripe", { name })}>
            {t("View")}
          </a>
        )}
      </div>
    </li>
  );
}

export default function BillingHistory() {
  const t = useT();
  const { toast } = useToast();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [opening, setOpening] = useState(false);

  const load = useCallback(
    () =>
      fetch("/api/subscription/invoices", { cache: "no-store" })
        .then(async (response) => {
          const body = await response.json().catch(() => null);
          if (!response.ok || !body || body.error || !Array.isArray(body.invoices)) throw new Error("invoices");
          setData(body);
          setFailed(false);
        })
        .catch(() => setFailed(true))
        .finally(() => setRetrying(false)),
    []
  );

  useEffect(() => {
    load();
  }, [load]);

  const openDetails = async () => {
    if (opening) return;
    setOpening(true);
    try {
      const response = await legalFetch("/api/subscription/portal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ return_to: `${window.location.pathname}${window.location.search}` }),
      });
      const body = await response.json();
      if (body.url) {
        window.location.href = body.url;
        return;
      }
      toast(t("Could not open billing"), t.api(body.message, "Try again in a moment."), { type: "error" });
    } catch {
      toast(t("Could not open billing"), t("Check your connection and try again."), { type: "error" });
    }
    setOpening(false);
  };

  const invoices = data?.invoices ?? [];
  const creditNotes = data?.creditNotes ?? [];

  return (
    <Panel
      id="billing"
      label={t("BILLING")}
      title={t("Invoices")}
      description={t("Invoices for your plan, a monthly document for the platform fees taken from your sales, and credit notes for refunds. Billing details sets the name, address and, if you have one, the company name and tax ID printed on them. Private individuals get documents with name and address only.")}
      className="qp-dash-enter"
      actions={
        data?.customer && (
          <Button variant="secondary" busy={opening} onClick={openDetails}>
            {opening ? t("Opening Stripe...") : t("Billing details")}
          </Button>
        )
      }
    >
      <div className="mt-6">
        {failed && !data ? (
          <ErrorState
            title={t("Invoices could not be loaded")}
            t={t}
            action={
              <Button
                busy={retrying}
                onClick={() => {
                  setRetrying(true);
                  load();
                }}
              >
                {retrying ? t("Checking") : t("Try again")}
              </Button>
            }
          >
            {t("Stripe did not answer just now. Your plan is not affected.")}
          </ErrorState>
        ) : !data ? (
          <div className="grid gap-2" aria-hidden="true">
            <Skeleton className="h-[74px] w-full rounded-xl" />
            <Skeleton className="h-[74px] w-full rounded-xl" />
          </div>
        ) : invoices.length === 0 && creditNotes.length === 0 ? (
          <EmptyState icon={DOCUMENT_ICON} title={t("No invoices yet")}>
            {t("Each plan payment gets an invoice here, and each month with platform fees gets a fee document, all with a PDF for your records.")}
          </EmptyState>
        ) : (
          <div className="flex flex-col gap-5">
            {invoices.length > 0 && (
              <ul className="grid gap-2" aria-label={t("Invoices")}>
                {invoices.map((invoice) => (
                  <DocumentRow
                    key={invoice.id}
                    title={invoice.description || (invoice.kind === "platform_fees" ? t("Platform fees") : t("Invoice"))}
                    badge={
                      <>
                        <Badge tone={TONE[invoice.status] ?? "neutral"}>{statusLabels(t)[invoice.status] ?? invoice.statusLabel}</Badge>
                        {invoice.kind === "platform_fees" && <Badge tone="accent">{t("Platform fees")}</Badge>}
                      </>
                    }
                    note={invoice.kind === "platform_fees" ? t("Collected from your sales as they happened") : null}
                    number={invoice.number}
                    created={invoice.created}
                    amount={t.money(invoice.total, invoice.currency)}
                    pdf={invoice.pdf}
                    url={invoice.url}
                    name={t("invoice {number}", { number: invoice.number || invoice.id })}
                  />
                ))}
              </ul>
            )}
            {creditNotes.length > 0 && (
              <div>
                <p className={labelClass}>{t("CREDIT NOTES")}</p>
                <ul className="mt-3 grid gap-2" aria-label={t("Credit notes")}>
                  {creditNotes.map((note) => (
                    <DocumentRow
                      key={note.id}
                      title={note.invoice ? t("Credit note for {invoice}", { invoice: note.invoice }) : t("Credit note")}
                      badge={<Badge tone="accent">{t("creditNote::Refund")}</Badge>}
                      number={note.number}
                      created={note.created}
                      amount={`-${t.money(note.total, note.currency)}`}
                      pdf={note.pdf}
                      name={t("credit note {number}", { number: note.number || note.id })}
                    />
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </Panel>
  );
}
