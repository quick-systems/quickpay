"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useSyncExternalStore } from "react";

import Modal from "@/components/ui/Modal";
import { Badge, Button, CopyButton, EmptyState, Notice, inputClass } from "@/components/ui/controls";
import { labelClass, segmentClass, segmentGroupClass, surfaceClass, textLinkClass } from "@/components/ui/styles";
import { usePopup } from "@/components/PopupContext";
import { useToast } from "@/components/ToastContext";
import { useT } from "@/components/i18n/I18nProvider";
import { msg } from "@/lib/i18n";

const STATE = {
  trialing: { label: msg("Trial"), tone: "accent" },
  active: { label: msg("subscription::Active"), tone: "success" },
  grace: { label: msg("Past due, in grace"), tone: "warning" },
  past_due: { label: msg("Past due"), tone: "danger" },
  canceling: { label: msg("Canceling"), tone: "warning" },
  unpaid: { label: msg("Unpaid"), tone: "danger" },
  incomplete: { label: msg("Incomplete"), tone: "neutral" },
  paused: { label: msg("subscription::Paused"), tone: "neutral" },
  ended: { label: msg("subscription::Ended"), tone: "neutral" },
};

const PROBLEMS = new Set(["grace", "past_due", "unpaid", "incomplete"]);

const FILTERS = [
  { key: "all", label: msg("All"), test: () => true },
  { key: "active", label: msg("subscription::Active"), test: (s) => s.state === "active" || s.state === "trialing" },
  { key: "canceling", label: msg("Canceling"), test: (s) => s.state === "canceling" },
  { key: "problems", label: msg("Payment problems"), test: (s) => PROBLEMS.has(s.state) },
  { key: "ended", label: msg("subscription::Ended"), test: (s) => s.state === "ended" || s.state === "paused" },
];

const TICK = 30000;
const subscribeClock = (callback) => {
  const timer = setInterval(callback, TICK);
  return () => clearInterval(timer);
};
const readClock = () => Math.floor(Date.now() / TICK) * TICK;
const readServerClock = () => null;
const useNow = () => useSyncExternalStore(subscribeClock, readClock, readServerClock);

const per = (interval) => (interval === "year" ? msg("year") : msg("month"));

function DateText({ iso, now }) {
  const t = useT();
  if (!iso) return null;
  const label = now === null ? iso.slice(0, 10) : t.date(iso, { dateStyle: "medium" }, "en-US");
  return <time dateTime={iso}>{label}</time>;
}

function StateBadge({ state }) {
  const t = useT();
  const item = STATE[state] ?? STATE.active;
  return <Badge tone={item.tone}>{t(item.label)}</Badge>;
}

function NextLine({ sub, now }) {
  const t = useT();
  if (sub.state === "trialing") return t("Trial ends {date}", { date: <DateText iso={sub.trialEnd ?? sub.currentPeriodEnd} now={now} /> });
  if (sub.state === "active") return t("Renews {date}", { date: <DateText iso={sub.currentPeriodEnd} now={now} /> });
  if (sub.state === "canceling") return t("Ends {date}", { date: <DateText iso={sub.currentPeriodEnd} now={now} /> });
  if (sub.state === "grace") return t("Access until {date} while Stripe retries", { date: <DateText iso={sub.accessUntil} now={now} /> });
  if (sub.state === "past_due") return t("Access ended, Stripe is still retrying");
  if (sub.state === "unpaid") return t("Waiting for the buyer to pay");
  if (sub.state === "incomplete") return t("First payment not finished");
  if (sub.endedAt) return t("Ended {date}", { date: <DateText iso={sub.endedAt} now={now} /> });
  return t("subscription::Ended");
}

function Stat({ label, children, highlight = false, className = "" }) {
  return (
    <div className={`min-w-0 rounded-qp-panel ${surfaceClass} px-4 py-4 sm:px-5 ${className}`}>
      <p className={labelClass}>{label}</p>
      <div className={`mt-2 break-words text-2xl font-semibold tabular-nums ${highlight ? "text-amber-300" : "text-white"}`}>{children}</div>
    </div>
  );
}

function DetailRow({ label, children }) {
  return (
    <div className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:gap-4">
      <dt className="shrink-0 qp-label text-white/45 sm:w-32 sm:pt-1">{label}</dt>
      <dd className="min-w-0 flex-1 text-sm font-medium text-white/80">{children}</dd>
    </div>
  );
}

function onlyWhenTopmost(close) {
  return () => {
    if (document.querySelectorAll('[role="dialog"][aria-modal="true"]').length > 1) return;
    close?.();
  };
}

export default function WebsiteSubscribers({ data, canManage = false, defaultCurrency = "PLN", productsHref = null }) {
  const t = useT();
  const router = useRouter();
  const { confirm } = usePopup();
  const { toast } = useToast();
  const now = useNow();
  const { subscribers, mrr } = data;

  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState(null);
  const [last, setLast] = useState(null);
  const [portalBusy, setPortalBusy] = useState(false);

  const live = openId ? subscribers.find((s) => s.id === openId) ?? null : null;
  if (live && live !== last) setLast(live);
  const shown = live ?? last;

  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.key, subscribers.filter(f.test).length])), [subscribers]);
  const visible = useMemo(() => {
    const test = FILTERS.find((f) => f.key === filter)?.test ?? (() => true);
    const needle = query.trim().toLowerCase();
    return subscribers.filter(
      (sub) => test(sub) && (!needle || [sub.product, sub.email, sub.id].some((field) => String(field ?? "").toLowerCase().includes(needle)))
    );
  }, [subscribers, filter, query]);

  const withAccess = subscribers.filter((s) => s.access.active).length;
  const problems = subscribers.filter((s) => PROBLEMS.has(s.state)).length;

  const ACTIONS = {
    cancel_at_period_end: {
      title: t("Cancel at the end of the period?"),
      body: (sub) =>
        t("The buyer keeps {product} until {date}. Nothing is charged after that.", {
          product: <b>{sub.product}</b>,
          date: <DateText iso={sub.currentPeriodEnd} now={now} />,
        }),
      confirmText: t("Cancel at period end"),
      done: t("Subscription will end at the period end"),
    },
    resume: {
      title: t("Keep this subscription?"),
      body: (sub) => t("The cancellation is withdrawn and {product} renews as usual.", { product: <b>{sub.product}</b> }),
      confirmText: t("Keep subscription"),
      done: t("Subscription resumed"),
    },
    cancel_now: {
      title: t("Cancel now?"),
      body: (sub) => t("The subscription and the buyer's access end today. The last payment for {product} is not refunded.", { product: <b>{sub.product}</b> }),
      confirmText: t("Cancel now"),
      destructive: true,
      done: t("Subscription canceled"),
    },
    refund_and_cancel: {
      title: t("Refund and cancel?"),
      body: (sub) =>
        t("The last payment of {amount} goes back to the buyer, and the subscription and their access end today.", {
          amount: <b>{t.money(sub.amount, sub.currency)}</b>,
        }),
      confirmText: t("Refund and cancel"),
      destructive: true,
      done: t("Refund started and subscription canceled"),
    },
  };

  const act = (sub, action) => {
    const spec = ACTIONS[action];
    confirm({
      title: spec.title,
      description: spec.body(sub),
      confirmText: spec.confirmText,
      cancelText: t("Back"),
      destructive: Boolean(spec.destructive),
      onConfirm: async () => {
        let result;
        try {
          const response = await fetch(`/api/website-subscriptions/${encodeURIComponent(sub.id)}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action }),
          });
          result = await response.json().catch(() => ({ error: true }));
        } catch {
          throw new Error(t("Could not reach the server. Check your connection."));
        }
        if (result.error) throw new Error(t.api(result.message, "Stripe did not accept the change."));
        toast(spec.done, sub.product, { type: "success" });
        router.refresh();
      },
    });
  };

  const openPortal = async (sub) => {
    if (portalBusy) return;
    setPortalBusy(true);
    try {
      const response = await fetch(`/api/website-subscriptions/${encodeURIComponent(sub.id)}/portal`, { method: "POST" });
      const result = await response.json().catch(() => ({ error: true }));
      if (result.error || !result.url) toast(t("Could not open the customer portal"), t.api(result.message, "Try again in a moment."), { type: "error" });
      else window.open(result.url, "_blank", "noopener,noreferrer");
    } catch {
      toast(t("Could not open the customer portal"), t("Check your connection and try again."), { type: "error" });
    }
    setPortalBusy(false);
  };

  const footer = shown ? (
    <>
      <Button onClick={() => setOpenId(null)}>{t("Close")}</Button>
      {canManage && shown.state !== "ended" && (
        <>
          {shown.hasCustomer && (
            <Button variant="ghost" busy={portalBusy} onClick={() => openPortal(shown)}>
              {t("Open customer portal")}
            </Button>
          )}
          {shown.payments > 0 && (
            <Button variant="dangerGhost" onClick={() => act(shown, "refund_and_cancel")}>
              {t("Refund and cancel")}
            </Button>
          )}
          <Button variant="dangerGhost" onClick={() => act(shown, "cancel_now")}>
            {t("Cancel now")}
          </Button>
          {shown.state === "canceling" ? (
            <Button variant="primary" onClick={() => act(shown, "resume")}>
              {t("Keep subscription")}
            </Button>
          ) : (
            shown.state !== "unpaid" &&
            shown.state !== "incomplete" && (
              <Button variant="primary" onClick={() => act(shown, "cancel_at_period_end")}>
                {t("Cancel at period end")}
              </Button>
            )
          )}
        </>
      )}
    </>
  ) : null;

  return (
    <div className="flex flex-col gap-6">
      <section aria-label={t("Subscription numbers")} className="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-3">
        <Stat label="MRR">
          {mrr.length === 0
            ? t.money(0, defaultCurrency)
            : mrr.map((row, index) => (
                <span key={row.currency} className={`block ${index > 0 ? "mt-0.5 text-base font-semibold text-white/60" : ""}`}>
                  {t.money(row.amount, row.currency)}
                </span>
              ))}
        </Stat>
        <Stat label={t("WITH ACCESS")}>{withAccess}</Stat>
        <Stat label={t("PAYMENT PROBLEMS")} highlight={problems > 0} className="col-span-2 md:col-span-1">
          {problems}
        </Stat>
      </section>

      <section className="flex flex-col gap-4" aria-labelledby="website-subscribers">
        <h2 id="website-subscribers" className={labelClass}>
          {t("SUBSCRIBERS")}
        </h2>
        {subscribers.length === 0 ? (
          <EmptyState
            title={t("No subscribers yet")}
            action={
              productsHref ? (
                <Link href={productsHref} className={textLinkClass}>
                  {t("Make a product recurring")}
                </Link>
              ) : null
            }
          >
            {t("Make a product bill every month or year, and buyers show up here as soon as they subscribe.")}
          </EmptyState>
        ) : (
          <>
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="qp-scroll max-w-full overflow-x-auto">
                <div className={`${segmentGroupClass} w-max`} role="group" aria-label={t("Filter subscribers")}>
                  {FILTERS.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      aria-pressed={filter === item.key}
                      onClick={() => setFilter(item.key)}
                      className={`${segmentClass(filter === item.key)} whitespace-nowrap`}
                    >
                      {t(item.label)}
                      <span
                        className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] ${
                          item.key === "problems" && counts.problems > 0 ? "bg-amber-300/10 text-amber-300" : "bg-white/5 text-white/50"
                        }`}
                      >
                        {counts[item.key]}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t("Product or email")}
                aria-label={t("Search subscribers")}
                className={`${inputClass} w-full lg:max-w-xs`}
              />
            </div>

            {visible.length === 0 ? (
              <EmptyState
                title={t("No subscribers match")}
                action={
                  <Button
                    size="sm"
                    onClick={() => {
                      setFilter("all");
                      setQuery("");
                    }}
                  >
                    {t("Clear filters")}
                  </Button>
                }
              >
                {t("Try another filter or search.")}
              </EmptyState>
            ) : (
              <div className="overflow-hidden rounded-qp-panel border border-qp-line bg-qp-surface">
                <div
                  className="hidden gap-4 border-b border-qp-line px-5 py-3 qp-label text-white/45 md:grid md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1.3fr)_10rem]"
                  aria-hidden="true"
                >
                  <span>{t("SUBSCRIPTION")}</span>
                  <span>{t("PRICE")}</span>
                  <span>{t("EMAIL")}</span>
                  <span>{t("STATUS")}</span>
                </div>
                <ul className="divide-y divide-white/5">
                  {visible.map((sub) => (
                    <li
                      key={sub.id}
                      className="relative flex flex-col gap-3 px-4 py-4 transition-colors duration-200 hover:bg-white/[0.03] motion-reduce:transition-none sm:px-5 md:grid md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1.3fr)_10rem] md:items-center md:gap-4"
                    >
                      <div className="flex min-w-0 items-start justify-between gap-3 md:block">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => setOpenId(sub.id)}
                            className="max-w-full cursor-pointer truncate text-left text-sm font-semibold text-white outline-none after:absolute after:inset-0 after:rounded-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-qp-accent/50"
                          >
                            {sub.product}
                          </button>
                          <p className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-white/40">
                            {PROBLEMS.has(sub.state) && <span className="h-1.5 w-1.5 rounded-full bg-amber-300" aria-hidden="true" />}
                            <span>
                              <NextLine sub={sub} now={now} />
                            </span>
                          </p>
                        </div>
                        <div className="shrink-0 md:hidden">
                          <StateBadge state={sub.state} />
                        </div>
                      </div>
                      <p className="text-sm font-semibold text-white">
                        {t.money(sub.amount, sub.currency)}
                        <span className="font-medium text-white/40"> / {t(per(sub.interval))}</span>
                      </p>
                      <span className="flex min-w-0 items-center gap-1">
                        <span className="truncate text-xs font-medium text-white/70">{sub.email ?? "-"}</span>
                        {sub.email && <CopyButton value={sub.email} label={t("Copy email")} className="relative z-10" />}
                      </span>
                      <div className="hidden md:block">
                        <StateBadge state={sub.state} />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
        <p className="text-xs font-medium text-white/40">
          {t("Every payment also shows on the {link}, where it can be exported and refunded. Your webhook gets subscription events with the buyer's access.", {
            link: (
              <Link href="/dash/sales?source=website" className={textLinkClass}>
                {t("Sales page")}
              </Link>
            ),
          })}
        </p>
      </section>

      <Modal
        open={Boolean(live)}
        onClose={onlyWhenTopmost(() => setOpenId(null))}
        size="md"
        title={t("Subscriber")}
        description={shown ? t("Since {date}", { date: <DateText iso={shown.createdAt} now={now} /> }) : null}
        footer={footer}
      >
        {shown && (
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-base font-semibold text-white">{shown.product}</p>
                <p className="mt-0.5 text-2xl font-semibold text-white">
                  {t.money(shown.amount, shown.currency)}
                  <span className="text-base font-semibold text-white/40"> / {t(per(shown.interval))}</span>
                </p>
              </div>
              <StateBadge state={shown.state} />
            </div>
            {shown.state === "grace" && (
              <Notice tone="warning" title={t("The last renewal failed")}>
                {t("Stripe retries the payment on its own. The buyer keeps access until the grace period ends.")}
              </Notice>
            )}
            <dl className="divide-y divide-white/5">
              <DetailRow label={t("NEXT")}>
                <NextLine sub={shown} now={now} />
              </DetailRow>
              <DetailRow label={t("ACCESS")}>
                {shown.access.active ? t("Until {date}", { date: <DateText iso={shown.access.until} now={now} /> }) : t("No access")}
              </DetailRow>
              <DetailRow label={t("PAID")}>
                {t.n(shown.payments, "{amount} in {count} payment", "{amount} in {count} payments", { amount: t.money(shown.paidTotal, shown.currency) })}
              </DetailRow>
              {shown.email && (
                <DetailRow label={t("EMAIL")}>
                  <span className="flex min-w-0 items-center gap-1">
                    <span className="truncate">{shown.email}</span>
                    <CopyButton value={shown.email} label={t("Copy email")} />
                  </span>
                </DetailRow>
              )}
              <DetailRow label="ID">
                <span className="flex min-w-0 items-center gap-1">
                  <span className="truncate font-mono text-xs text-white/60">{shown.id}</span>
                  <CopyButton value={shown.id} label={t("Copy subscription ID")} />
                </span>
              </DetailRow>
            </dl>
            {!canManage && shown.state !== "ended" && (
              <p className="text-xs font-medium text-white/40">{t("Your role on this team can see subscribers but not cancel or refund them.")}</p>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
