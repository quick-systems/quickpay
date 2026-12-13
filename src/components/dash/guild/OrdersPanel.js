"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useSyncExternalStore } from "react";

import Modal from "@/components/ui/Modal";
import { Badge, Button, EmptyState, inputClass } from "@/components/ui/controls";
import { usePopup } from "@/components/PopupContext";
import { useToast } from "@/components/ToastContext";
import { formatMoney } from "@/lib/currencies";

const STATUS = {
  pending: { label: "Delivering", tone: "accent" },
  retrying: { label: "Retrying", tone: "warning" },
  failed: { label: "Delivery failed", tone: "danger" },
  waiting_code: { label: "Waiting for codes", tone: "warning" },
  over_limit: { label: "Over buyer limit", tone: "warning" },
  delivered: { label: "Delivered", tone: "success" },
  refunded: { label: "Refunded", tone: "neutral" },
  no_buyer: { label: "No Discord buyer", tone: "neutral" },
};

const ATTENTION = new Set(["failed", "waiting_code", "retrying", "over_limit"]);

const FILTERS = [
  { key: "all", label: "All", test: () => true },
  { key: "attention", label: "Needs attention", test: (o) => ATTENTION.has(o.status) },
  { key: "delivered", label: "Delivered", test: (o) => o.status === "delivered" },
  { key: "refunded", label: "Refunded", test: (o) => o.status === "refunded" },
];

const TICK = 30000;
const subscribeClock = (callback) => {
  const timer = setInterval(callback, TICK);
  return () => clearInterval(timer);
};
const readClock = () => Math.floor(Date.now() / TICK) * TICK;
const readServerClock = () => null;
const useNow = () => useSyncExternalStore(subscribeClock, readClock, readServerClock);

const relativeFormat = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
const UNITS = [
  ["minute", 60],
  ["hour", 3600],
  ["day", 86400],
  ["week", 604800],
  ["month", 2592000],
  ["year", 31536000],
];

function relativeTime(iso, now) {
  const seconds = (new Date(iso).getTime() - now) / 1000;
  const abs = Math.abs(seconds);
  if (abs < 45) return "just now";
  let unit = UNITS[0];
  for (const candidate of UNITS) if (abs >= candidate[1]) unit = candidate;
  return relativeFormat.format(Math.round(seconds / unit[1]), unit[0]);
}

const exactTime = (iso) => new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
const longDate = (iso) => new Date(iso).toLocaleDateString("en-US", { dateStyle: "long" });

const maskCode = (code) =>
  code.length <= 6 ? "•".repeat(code.length) : `${code.slice(0, 3)}${"•".repeat(Math.min(8, code.length - 6))}${code.slice(-3)}`;

function onlyWhenTopmost(close) {
  return () => {
    if (document.querySelectorAll('[role="dialog"][aria-modal="true"]').length > 1) return;
    close?.();
  };
}

function StatusBadge({ status, refundPending }) {
  if (refundPending) return <Badge tone="neutral">Refund pending</Badge>;
  const item = STATUS[status] ?? STATUS.pending;
  return <Badge tone={item.tone}>{item.label}</Badge>;
}

function CopyIcon({ copied }) {
  return copied ? (
    <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 text-emerald-300" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M4 10.5l4 4 8-9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ) : (
    <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <rect x="7" y="7" width="10" height="10" rx="2" />
      <path d="M13 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2" strokeLinecap="round" />
    </svg>
  );
}

function CopyButton({ value, label, className = "" }) {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);

  const copy = async (event) => {
    event.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast("Could not copy", "Your browser blocked clipboard access.", { type: "error" });
    }
  };

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={copied ? "Copied" : label}
      title={copied ? "Copied" : label}
      className={`relative z-10 flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-white/40 outline-none transition-colors duration-200 hover:bg-white/5 hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/50 ${className}`}
    >
      <CopyIcon copied={copied} />
    </button>
  );
}

function Buyer({ order }) {
  if (!order.email && !order.discordUserId) return <span className="text-xs font-medium text-white/30">Unknown buyer</span>;
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      {order.email && (
        <span className="flex min-w-0 items-center gap-1">
          <span className="truncate text-xs font-medium text-white/70">{order.email}</span>
          <CopyButton value={order.email} label="Copy email" />
        </span>
      )}
      {order.discordUserId && (
        <span className="flex min-w-0 items-center gap-1">
          <span className="truncate font-mono text-[11px] text-white/45">{order.discordUserId}</span>
          <CopyButton value={order.discordUserId} label="Copy Discord user ID" />
        </span>
      )}
    </div>
  );
}

function When({ iso, now }) {
  if (!iso) return null;
  if (now === null) {
    return <time dateTime={iso}>{iso.slice(0, 10)}</time>;
  }
  return (
    <time dateTime={iso} title={exactTime(iso)}>
      {relativeTime(iso, now)}
    </time>
  );
}

function DetailRow({ label, children }) {
  return (
    <div className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:gap-4">
      <dt className="shrink-0 font-mono text-[10px] tracking-[0.25em] text-white/40 sm:w-32 sm:pt-1">{label}</dt>
      <dd className="min-w-0 flex-1 text-sm font-medium text-white/80">{children}</dd>
    </div>
  );
}

function timeline(order, refundPending) {
  const steps = [{ title: "Paid", at: order.createdAt, done: true }];
  if (order.deliveredAt) steps.push({ title: "Delivered", at: order.deliveredAt, done: true });

  if (order.status === "refunded") {
    steps.push({ title: "Refunded", note: "The money went back to the buyer.", done: true });
  } else if (refundPending) {
    steps.push({ title: "Refund pending", note: "Stripe confirms refunds in a few seconds.", current: true });
  } else if (order.status === "pending") {
    steps.push({ title: "Delivering", note: "The bot is sending this order now.", current: true });
  } else if (order.status === "retrying") {
    steps.push({ title: "Retrying delivery", note: "The last attempt failed. The bot keeps trying on its own.", current: true, tone: "warning" });
  } else if (order.status === "failed") {
    steps.push({ title: "Delivery failed", note: "The bot stopped trying. Fix the problem below, then retry.", current: true, tone: "danger" });
  } else if (order.status === "waiting_code") {
    steps.push({
      title: "Waiting for codes",
      note: `Add codes to ${order.product} and this order is delivered automatically.`,
      current: true,
      tone: "warning",
    });
  } else if (order.status === "over_limit") {
    steps.push({
      title: "Over the buyer limit",
      note: "This buyer already reached the limit for this product, so the order was not delivered. Refund it, or send it anyway.",
      current: true,
      tone: "warning",
    });
  } else if (order.status === "no_buyer") {
    steps.push({ title: "No Discord buyer", note: "This payment has no Discord account attached, so there is nothing to deliver.", current: true });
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
  const steps = timeline(order, refundPending);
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
            {step.at && <p className="text-xs font-medium text-white/45">{exactTime(step.at)}</p>}
            {step.note && <p className="mt-0.5 text-xs font-medium text-white/45">{step.note}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

function roleLine(order, now) {
  if (order.roleRemoved) return "Role removed";
  if (order.roleExpiresAt) {
    const past = now !== null && new Date(order.roleExpiresAt).getTime() < now;
    return `Role ${past ? "expired" : "expires"} ${longDate(order.roleExpiresAt)}`;
  }
  return "Permanent role";
}

function CodeReveal({ code }) {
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
        {open ? "Hide" : "Show"}
      </button>
      <CopyButton value={code} label="Copy code" />
    </span>
  );
}

function OrderDetails({ order, refundPending, now }) {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-base font-bold text-white">{order.product}</p>
          <p className="mt-0.5 text-2xl font-black text-white">{formatMoney(order.amount, order.currency)}</p>
        </div>
        <StatusBadge status={order.status} refundPending={refundPending} />
      </div>

      <section aria-label="Timeline" className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
        <Timeline order={order} refundPending={refundPending} />
      </section>

      {order.error && order.status !== "delivered" && order.status !== "refunded" && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/[0.07] p-4">
          <p className="font-mono text-[10px] tracking-[0.25em] text-red-400/80">LAST DELIVERY ERROR</p>
          <p className="mt-1 break-words text-sm font-medium text-white/80">{order.error}</p>
        </div>
      )}

      <dl className="divide-y divide-white/5">
        {order.role && (
          <DetailRow label="ROLE">
            <span className="font-bold text-white">@{order.role}</span>
            <span className="block text-xs text-white/45">{roleLine(order, now)}</span>
          </DetailRow>
        )}
        {order.code && (
          <DetailRow label="CODE">
            <CodeReveal code={order.code} />
          </DetailRow>
        )}
        {order.email && (
          <DetailRow label="EMAIL">
            <span className="flex min-w-0 items-center gap-1">
              <span className="truncate">{order.email}</span>
              <CopyButton value={order.email} label="Copy email" />
            </span>
          </DetailRow>
        )}
        <DetailRow label="DISCORD ID">
          {order.discordUserId ? (
            <span className="flex min-w-0 items-center gap-1">
              <span className="truncate font-mono text-xs">{order.discordUserId}</span>
              <CopyButton value={order.discordUserId} label="Copy Discord user ID" />
            </span>
          ) : (
            <span className="text-white/40">None</span>
          )}
        </DetailRow>
        <DetailRow label="ORDER ID">
          <span className="flex min-w-0 items-center gap-1">
            <span className="truncate font-mono text-xs text-white/60">{order.id}</span>
            <CopyButton value={order.id} label="Copy order ID" />
          </span>
        </DetailRow>
      </dl>
    </div>
  );
}

export default function OrdersPanel({ orders }) {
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
        toast("Could not queue delivery", body.message || "Try again in a moment.", { type: "error" });
      } else {
        toast(
          order.status === "delivered" ? "Sending again" : "Delivery queued",
          body.roleEnded
            ? "The role has ended, so only the code and message are sent again."
            : "The bot picks it up within a minute.",
          { type: "success" }
        );
        router.refresh();
      }
    } catch {
      toast("Could not queue delivery", "Check your connection and try again.", { type: "error" });
    }
    setRetrying(false);
  };

  const refund = (order) =>
    confirm({
      title: "Refund this order?",
      description: (
        <>
          <b>{formatMoney(order.amount, order.currency)}</b> goes back to the buyer for <b>{order.product}</b>.
        </>
      ),
      body: (
        <ul className="flex list-disc flex-col gap-1 pl-5 text-sm font-medium text-white/55">
          {order.role && <li>The @{order.role} role is removed automatically once the refund goes through.</li>}
          <li>Refunds usually complete in a few seconds.</li>
        </ul>
      ),
      confirmText: "Refund",
      cancelText: "Cancel",
      destructive: true,
      onConfirm: async () => {
        let body;
        try {
          const response = await fetch(`/api/sales/${order.id}/refund`, { method: "POST" });
          body = await response.json().catch(() => ({ error: true }));
        } catch {
          toast("Refund failed", "Check your connection and try again.", { type: "error" });
          throw new Error("Could not reach the server. Check your connection.");
        }
        if (body.error) {
          const message = body.message || "Stripe did not accept the refund.";
          toast("Refund failed", message, { type: "error" });
          throw new Error(message);
        }
        setRefundPending((prev) => new Set(prev).add(order.id));
        toast("Refund started", "It completes in a few seconds.", { type: "success" });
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
      <Button onClick={() => setOpenId(null)}>Close</Button>
      {canRefund && (
        <Button variant="dangerGhost" onClick={() => refund(shown)} disabled={retrying}>
          Refund
        </Button>
      )}
      {canRetry && (
        <Button variant="primary" onClick={() => retry(shown)} busy={retrying}>
          {shown.status === "delivered" ? "Send again" : shown.status === "over_limit" ? "Send anyway" : "Retry delivery"}
        </Button>
      )}
    </>
  ) : null;

  if (orders.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <EmptyState title="No orders yet">Orders show up here as soon as someone pays through /buy in this server.</EmptyState>
        <SalesNote />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="qp-scroll max-w-full overflow-x-auto">
          <div className="flex w-max gap-1 rounded-xl border border-white/10 bg-white/5 p-1" role="group" aria-label="Filter orders">
            {FILTERS.map((item) => (
              <button
                key={item.key}
                type="button"
                aria-pressed={filter === item.key}
                onClick={() => setFilter(item.key)}
                className={`flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-[#b66dff]/50 ${
                  filter === item.key ? "bg-white/10 text-white" : "text-white/45 hover:text-white"
                }`}
              >
                {item.label}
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
            placeholder="Product, email, Discord ID, order ID"
            aria-label="Search orders"
            className={`${inputClass} pl-9`}
          />
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          title="No orders match"
          action={
            <Button
              size="sm"
              onClick={() => {
                setFilter("all");
                setQuery("");
              }}
            >
              Clear filters
            </Button>
          }
        >
          {filter === "attention" && !query.trim() ? "Nothing needs your attention right now." : "Try another filter or search."}
        </EmptyState>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0d0d0f]">
          <div
            className="hidden gap-4 border-b border-white/10 px-5 py-3 font-mono text-[10px] tracking-[0.25em] text-white/40 md:grid md:grid-cols-[minmax(0,1.6fr)_minmax(0,0.8fr)_minmax(0,1.4fr)_9rem]"
            aria-hidden="true"
          >
            <span>PRODUCT</span>
            <span>AMOUNT</span>
            <span>BUYER</span>
            <span>STATUS</span>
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
                  <p className="text-sm font-black text-white md:font-bold">{formatMoney(order.amount, order.currency)}</p>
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
        title="Order details"
        description={shown ? <When iso={shown.createdAt} now={now} /> : null}
        footer={footer}
      >
        {shown && <OrderDetails key={shown.id} order={shown} refundPending={isRefundPending(shown)} now={now} />}
      </Modal>
    </div>
  );
}

function SalesNote() {
  return (
    <p className="text-xs font-medium text-white/40">
      Showing the latest 100 orders in this server. Refunds, buyer emails, full history and CSV export are only
      available to the account that received the payment, on its{" "}
      <Link href="/dash/sales" className="font-bold text-[#b66dff] transition-colors duration-200 hover:text-white">
        Sales page
      </Link>
      .
    </p>
  );
}
