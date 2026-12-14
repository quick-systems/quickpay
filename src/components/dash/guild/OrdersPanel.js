"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useSyncExternalStore } from "react";

import Modal from "@/components/ui/Modal";
import { Badge, Button, CopyButton as SharedCopyButton, EmptyState, inputClass } from "@/components/ui/controls";
import { segmentClass, segmentGroupClass, textLinkClass } from "@/components/ui/styles";
import { usePopup } from "@/components/PopupContext";
import { useToast } from "@/components/ToastContext";
import { useT } from "@/components/i18n/I18nProvider";
import { msg } from "@/lib/i18n";

const STATUS = {
  pending: { label: msg("Delivering"), tone: "accent" },
  retrying: { label: msg("Retrying"), tone: "warning" },
  failed: { label: msg("Delivery failed"), tone: "danger" },
  waiting_code: { label: msg("Waiting for codes"), tone: "warning" },
  over_limit: { label: msg("Over buyer limit"), tone: "warning" },
  delivered: { label: msg("Delivered"), tone: "success" },
  refunded: { label: msg("Refunded"), tone: "neutral" },
  no_buyer: { label: msg("No Discord buyer"), tone: "neutral" },
};

const ATTENTION = new Set(["failed", "waiting_code", "retrying", "over_limit"]);

const FILTERS = [
  { key: "all", label: msg("All"), test: () => true },
  { key: "attention", label: msg("Needs attention"), test: (o) => ATTENTION.has(o.status) },
  { key: "delivered", label: msg("Delivered"), test: (o) => o.status === "delivered" },
  { key: "refunded", label: msg("Refunded"), test: (o) => o.status === "refunded" },
];

const KNOWN_ERRORS = new Set([
  msg("Out of codes: add more codes to this product, then retry delivery."),
  msg("Assigning a code to this order."),
  msg("Over the per-buyer limit: refund this order, or send it anyway."),
]);

const TICK = 30000;
const subscribeClock = (callback) => {
  const timer = setInterval(callback, TICK);
  return () => clearInterval(timer);
};
const readClock = () => Math.floor(Date.now() / TICK) * TICK;
const readServerClock = () => null;
const useNow = () => useSyncExternalStore(subscribeClock, readClock, readServerClock);

const relativeFormats = new Map();
const UNITS = [
  ["minute", 60],
  ["hour", 3600],
  ["day", 86400],
  ["week", 604800],
  ["month", 2592000],
  ["year", 31536000],
];

function CopyButton(props) {
  return <SharedCopyButton {...props} className="relative z-10" />;
}

function relativeTime(t, iso, now) {
  const seconds = (new Date(iso).getTime() - now) / 1000;
  const abs = Math.abs(seconds);
  if (abs < 45) return t("just now");
  let unit = UNITS[0];
  for (const candidate of UNITS) if (abs >= candidate[1]) unit = candidate;
  if (!relativeFormats.has(t.lang)) relativeFormats.set(t.lang, new Intl.RelativeTimeFormat(t.lang, { numeric: "auto" }));
  return relativeFormats.get(t.lang).format(Math.round(seconds / unit[1]), unit[0]);
}

const exactTime = (t, iso) => t.date(iso, { dateStyle: "medium", timeStyle: "short" }, "en-US");
const longDate = (t, iso) => t.date(iso, { dateStyle: "long" }, "en-US");

const maskCode = (code) =>
  code.length <= 6 ? "•".repeat(code.length) : `${code.slice(0, 3)}${"•".repeat(Math.min(8, code.length - 6))}${code.slice(-3)}`;

function onlyWhenTopmost(close) {
  return () => {
    if (document.querySelectorAll('[role="dialog"][aria-modal="true"]').length > 1) return;
    close?.();
  };
}

function StatusBadge({ status, refundPending }) {
  const t = useT();
  if (refundPending) return <Badge tone="neutral">{t("Refund pending")}</Badge>;
  const item = STATUS[status] ?? STATUS.pending;
  return <Badge tone={item.tone}>{t(item.label)}</Badge>;
}

function Buyer({ order }) {
  const t = useT();
  if (!order.email && !order.discordUserId) return <span className="text-xs font-medium text-white/45">{t("Unknown buyer")}</span>;
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      {order.email && (
        <span className="flex min-w-0 items-center gap-1">
          <span className="truncate text-xs font-medium text-white/70">{order.email}</span>
          <CopyButton value={order.email} label={t("Copy email")} />
        </span>
      )}
      {order.discordUserId && (
        <span className="flex min-w-0 items-center gap-1">
          <span className="truncate font-mono text-[11px] text-white/45">{order.discordUserId}</span>
          <CopyButton value={order.discordUserId} label={t("Copy Discord user ID")} />
        </span>
      )}
    </div>
  );
}

function When({ iso, now }) {
  const t = useT();
  if (!iso) return null;
  if (now === null) {
    return <time dateTime={iso}>{iso.slice(0, 10)}</time>;
  }
  return (
    <time dateTime={iso} title={exactTime(t, iso)}>
      {relativeTime(t, iso, now)}
    </time>
  );
}

function DetailRow({ label, children }) {
  return (
    <div className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:gap-4">
      <dt className="shrink-0 font-mono text-[10px] tracking-[0.25em] text-white/45 sm:w-32 sm:pt-1">{label}</dt>
      <dd className="min-w-0 flex-1 text-sm font-medium text-white/80">{children}</dd>
    </div>
  );
}

function timeline(t, order, refundPending) {
  const steps = [{ title: t("Paid"), at: order.createdAt, done: true }];
  if (order.deliveredAt) steps.push({ title: t("Delivered"), at: order.deliveredAt, done: true });

  if (order.status === "refunded") {
    steps.push({ title: t("Refunded"), note: t("The money went back to the buyer."), done: true });
  } else if (refundPending) {
    steps.push({ title: t("Refund pending"), note: t("Stripe confirms refunds in a few seconds."), current: true });
  } else if (order.status === "pending") {
    steps.push({ title: t("Delivering"), note: t("The bot is sending this order now."), current: true });
  } else if (order.status === "retrying") {
    steps.push({ title: t("Retrying delivery"), note: t("The last attempt failed. The bot keeps trying on its own."), current: true, tone: "warning" });
  } else if (order.status === "failed") {
    steps.push({ title: t("Delivery failed"), note: t("The bot stopped trying. Fix the problem below, then retry."), current: true, tone: "danger" });
  } else if (order.status === "waiting_code") {
    steps.push({
      title: t("Waiting for codes"),
      note: t("Add codes to {product} and this order is delivered automatically.", { product: order.product }),
      current: true,
      tone: "warning",
    });
  } else if (order.status === "over_limit") {
    steps.push({
      title: t("Over the buyer limit"),
      note: t("This buyer already reached the limit for this product, so the order was not delivered. Refund it, or send it anyway."),
      current: true,
      tone: "warning",
    });
  } else if (order.status === "no_buyer") {
    steps.push({ title: t("No Discord buyer"), note: t("This payment has no Discord account attached, so there is nothing to deliver."), current: true });
  }
  return steps;
}

const DOT = {
  done: "bg-emerald-300",
  current: "bg-[#b66dff]",
  warning: "bg-amber-300",
  danger: "bg-red-400",
};

function Timeline({ order, refundPending }) {
  const t = useT();
  const steps = timeline(t, order, refundPending);
  return (
    <ol className="flex flex-col">
      {steps.map((step, index) => (
        <li key={step.title} className="relative flex gap-3 pb-4 last:pb-0">
          {index < steps.length - 1 && <span className="absolute left-[5px] top-4 h-[calc(100%-12px)] w-px bg-white/10" aria-hidden="true" />}
          <span
            className={`mt-1.5 h-[11px] w-[11px] shrink-0 rounded-full ${DOT[step.tone] ?? (step.current ? DOT.current : DOT.done)}`}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <p className="text-sm font-bold text-white">{step.title}</p>
            {step.at && <p className="text-xs font-medium text-white/45">{exactTime(t, step.at)}</p>}
            {step.note && <p className="mt-0.5 text-xs font-medium text-white/45">{step.note}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

function roleLine(t, order, now) {
  if (order.roleRemoved) return t("Role removed");
  if (order.subscription) return t("Subscription role, kept while the subscription is paid");
  if (order.roleExpiresAt) {
    const past = now !== null && new Date(order.roleExpiresAt).getTime() < now;
    const date = longDate(t, order.roleExpiresAt);
    return past ? t("Role expired {date}", { date }) : t("Role expires {date}", { date });
  }
  return t("Permanent role");
}

function CodeReveal({ code }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <span className="flex min-w-0 items-center gap-1">
      <span className={`min-w-0 break-all font-mono text-xs ${open ? "text-white" : "text-white/50"}`}>{open ? code : maskCode(code)}</span>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-pressed={open}
        className="shrink-0 cursor-pointer rounded-lg px-2 py-1 text-xs font-bold text-white/50 outline-none transition-colors duration-200 hover:bg-white/5 hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/50"
      >
        {open ? t("Hide") : t("Show")}
      </button>
      <CopyButton value={code} label={t("Copy code")} />
    </span>
  );
}

function OrderDetails({ order, refundPending, now }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-base font-bold text-white">{order.product}</p>
          <p className="mt-0.5 text-2xl font-black text-white">{t.money(order.amount, order.currency)}</p>
        </div>
        <StatusBadge status={order.status} refundPending={refundPending} />
      </div>

      <section aria-label={t("Timeline")} className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
        <Timeline order={order} refundPending={refundPending} />
      </section>

      {order.error && order.status !== "delivered" && order.status !== "refunded" && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/[0.07] p-4">
          <p className="font-mono text-[10px] tracking-[0.25em] text-red-400/80">{t("LAST DELIVERY ERROR")}</p>
          <p className="mt-1 break-words text-sm font-medium text-white/80">{KNOWN_ERRORS.has(order.error) ? t(order.error) : order.error}</p>
        </div>
      )}

      <dl className="divide-y divide-white/5">
        {order.role && (
          <DetailRow label={t("ROLE")}>
            <span className="font-bold text-white">@{order.role}</span>
            <span className="block text-xs text-white/45">{roleLine(t, order, now)}</span>
          </DetailRow>
        )}
        {order.code && (
          <DetailRow label={t("CODE")}>
            <CodeReveal code={order.code} />
          </DetailRow>
        )}
        {order.email && (
          <DetailRow label={t("EMAIL")}>
            <span className="flex min-w-0 items-center gap-1">
              <span className="truncate">{order.email}</span>
              <CopyButton value={order.email} label={t("Copy email")} />
            </span>
          </DetailRow>
        )}
        <DetailRow label={t("DISCORD ID")}>
          {order.discordUserId ? (
            <span className="flex min-w-0 items-center gap-1">
              <span className="truncate font-mono text-xs">{order.discordUserId}</span>
              <CopyButton value={order.discordUserId} label={t("Copy Discord user ID")} />
            </span>
          ) : (
            <span className="text-white/40">{t("None")}</span>
          )}
        </DetailRow>
        <DetailRow label={t("ORDER ID")}>
          <span className="flex min-w-0 items-center gap-1">
            <span className="truncate font-mono text-xs text-white/60">{order.id}</span>
            <CopyButton value={order.id} label={t("Copy order ID")} />
          </span>
        </DetailRow>
      </dl>
    </div>
  );
}

export default function OrdersPanel({ orders }) {
  const t = useT();
  const router = useRouter();
  const { confirm } = usePopup();
  const { toast } = useToast();
  const now = useNow();

  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState(null);
  const [last, setLast] = useState(null);
  const [retrying, setRetrying] = useState(false);
  const [refundPending, setRefundPending] = useState(() => new Set());

  const live = openId ? orders.find((o) => o.id === openId) ?? null : null;
  if (live && live !== last) setLast(live);
  const shown = live ?? last;

  const counts = useMemo(
    () => Object.fromEntries(FILTERS.map((f) => [f.key, orders.filter(f.test).length])),
    [orders]
  );

  const visible = useMemo(() => {
    const test = FILTERS.find((f) => f.key === filter)?.test ?? (() => true);
    const needle = query.trim().toLowerCase();
    return orders.filter((order) => {
      if (!test(order)) return false;
      if (!needle) return true;
      return [order.product, order.email, order.discordUserId, order.id].some((field) =>
        String(field ?? "").toLowerCase().includes(needle)
      );
    });
  }, [orders, filter, query]);

  const isRefundPending = (order) => order.status !== "refunded" && refundPending.has(order.id);

  const retry = async (order) => {
    if (retrying) return;
    setRetrying(true);
    try {
      const response = await fetch(`/api/sales/${order.id}/redeliver`, { method: "POST" });
      const body = await response.json().catch(() => ({ error: true }));
      if (body.error) {
        toast(t("Could not queue delivery"), t.api(body.message, "Try again in a moment."), { type: "error" });
      } else {
        toast(
          order.status === "delivered" ? t("Sending again") : t("Delivery queued"),
          body.roleEnded
            ? t("The role has ended, so only the code and message are sent again.")
            : t("The bot picks it up within a minute."),
          { type: "success" }
        );
        router.refresh();
      }
    } catch {
      toast(t("Could not queue delivery"), t("Check your connection and try again."), { type: "error" });
    }
    setRetrying(false);
  };

  const refund = (order) =>
    confirm({
      title: t("Refund this order?"),
      description: t("{amount} goes back to the buyer for {product}.", {
        amount: <b>{t.money(order.amount, order.currency)}</b>,
        product: <b>{order.product}</b>,
      }),
      body: (
        <ul className="flex list-disc flex-col gap-1 pl-5 text-sm font-medium text-white/55">
          {order.role && <li>{t("The @{role} role is removed automatically once the refund goes through.", { role: order.role })}</li>}
          <li>{t("Refunds usually complete in a few seconds. Stripe keeps its processing fee.")}</li>
          <li>
            <a href="/docs#seller-refunds" target="_blank" rel="noopener noreferrer" className="font-bold text-white/80 underline decoration-white/25 underline-offset-2 hover:text-white">
              {t("About refunds")}
            </a>
          </li>
        </ul>
      ),
      confirmText: t("Refund"),
      cancelText: t("Cancel"),
      destructive: true,
      onConfirm: async () => {
        let body;
        try {
          const response = await fetch(`/api/sales/${order.id}/refund`, { method: "POST" });
          body = await response.json().catch(() => ({ error: true }));
        } catch {
          toast(t("Refund failed"), t("Check your connection and try again."), { type: "error" });
          throw new Error(t("Could not reach the server. Check your connection."));
        }
        if (body.error) {
          const message = t.api(body.message, "Stripe did not accept the refund.");
          toast(t("Refund failed"), message, { type: "error" });
          throw new Error(message);
        }
        setRefundPending((prev) => new Set(prev).add(order.id));
        toast(t("Refund started"), t("It completes in a few seconds."), { type: "success" });
        router.refresh();
        setTimeout(() => router.refresh(), 5000);
      },
    });

  const roleEnded = (order) =>
    Boolean(order.role) &&
    (order.roleRemoved || (order.roleExpiresAt !== null && now !== null && new Date(order.roleExpiresAt).getTime() <= now));
  const resendable = (order) =>
    order.status !== "delivered" || (order.role && !roleEnded(order)) || Boolean(order.code) || order.hasMessage;
  const canRetry =
    shown &&
    ["failed", "retrying", "delivered", "over_limit"].includes(shown.status) &&
    resendable(shown) &&
    !isRefundPending(shown);
  const canRefund = shown && shown.canRefund === true && shown.status !== "refunded" && !isRefundPending(shown);

  const footer = shown ? (
    <>
      <Button onClick={() => setOpenId(null)}>{t("Close")}</Button>
      {canRefund && (
        <Button variant="dangerGhost" onClick={() => refund(shown)} disabled={retrying}>
          {t("Refund")}
        </Button>
      )}
      {canRetry && (
        <Button variant="primary" onClick={() => retry(shown)} busy={retrying}>
          {shown.status === "delivered" ? t("Send again") : shown.status === "over_limit" ? t("Send anyway") : t("Retry delivery")}
        </Button>
      )}
    </>
  ) : null;

  if (orders.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <EmptyState title={t("No orders yet")}>{t("Orders show up here as soon as someone pays through /buy in this server.")}</EmptyState>
        <SalesNote />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="qp-scroll max-w-full overflow-x-auto">
          <div className={`${segmentGroupClass} w-max`} role="group" aria-label={t("Filter orders")}>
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
                    item.key === "attention" && counts.attention > 0 ? "bg-amber-300/10 text-amber-300" : "bg-white/5 text-white/50"
                  }`}
                >
                  {counts[item.key]}
                </span>
              </button>
            ))}
          </div>
        </div>
        <div className="relative w-full lg:max-w-xs">
          <svg
            viewBox="0 0 20 20"
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/30"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            aria-hidden="true"
          >
            <circle cx="9" cy="9" r="5.5" />
            <path d="M13 13l4 4" strokeLinecap="round" />
          </svg>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("Product, email, Discord ID, order ID")}
            aria-label={t("Search orders")}
            className={`${inputClass} pl-9`}
          />
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          title={t("No orders match")}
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
          {filter === "attention" && !query.trim() ? t("Nothing needs your attention right now.") : t("Try another filter or search.")}
        </EmptyState>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0d0d0f]">
          <div
            className="hidden gap-4 border-b border-white/10 px-5 py-3 font-mono text-[10px] tracking-[0.25em] text-white/45 md:grid md:grid-cols-[minmax(0,1.6fr)_minmax(0,0.8fr)_minmax(0,1.4fr)_9rem]"
            aria-hidden="true"
          >
            <span>{t("PRODUCT")}</span>
            <span>{t("AMOUNT")}</span>
            <span>{t("BUYER")}</span>
            <span>{t("STATUS")}</span>
          </div>
          <ul className="divide-y divide-white/5">
            {visible.map((order) => {
              const attention = ATTENTION.has(order.status);
              return (
                <li
                  key={order.id}
                  className="relative flex flex-col gap-3 px-4 py-4 transition-colors duration-200 hover:bg-white/[0.03] sm:px-5 md:grid md:grid-cols-[minmax(0,1.6fr)_minmax(0,0.8fr)_minmax(0,1.4fr)_9rem] md:items-center md:gap-4"
                >
                  <div className="flex min-w-0 items-start justify-between gap-3 md:block">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => setOpenId(order.id)}
                        className="max-w-full cursor-pointer truncate text-left text-sm font-bold text-white outline-none after:absolute after:inset-0 after:rounded-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-[#b66dff]/50"
                      >
                        {order.product}
                      </button>
                      <p className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-white/40">
                        {attention && <span className="h-1.5 w-1.5 rounded-full bg-amber-300" aria-hidden="true" />}
                        <When iso={order.createdAt} now={now} />
                      </p>
                    </div>
                    <div className="shrink-0 md:hidden">
                      <StatusBadge status={order.status} refundPending={isRefundPending(order)} />
                    </div>
                  </div>
                  <p className="text-sm font-black text-white md:font-bold">{t.money(order.amount, order.currency)}</p>
                  <Buyer order={order} />
                  <div className="hidden md:block">
                    <StatusBadge status={order.status} refundPending={isRefundPending(order)} />
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <SalesNote />

      <Modal
        open={Boolean(live)}
        onClose={onlyWhenTopmost(() => setOpenId(null))}
        busy={retrying}
        size="md"
        title={t("Order details")}
        description={shown ? <When iso={shown.createdAt} now={now} /> : null}
        footer={footer}
      >
        {shown && <OrderDetails key={shown.id} order={shown} refundPending={isRefundPending(shown)} now={now} />}
      </Modal>
    </div>
  );
}

function SalesNote() {
  const t = useT();
  return (
    <p className="text-xs font-medium text-white/40">
      {t("Showing the latest 100 orders in this server. Refunds, buyer emails, full history and CSV export are only available to the account that received the payment, on its {link}.", {
        link: (
          <Link href="/dash/sales" className={textLinkClass}>
            {t("Sales page")}
          </Link>
        ),
      })}
    </p>
  );
}
