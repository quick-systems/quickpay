"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useSyncExternalStore } from "react";

import Modal from "@/components/ui/Modal";
import { Badge, Button, CopyButton, EmptyState, Notice, inputClass } from "@/components/ui/controls";
import { labelClass, segmentClass, segmentGroupClass, surfaceClass, textLinkClass } from "@/components/ui/styles";
import { usePopup } from "@/components/PopupContext";
import { useToast } from "@/components/ToastContext";
import { roleHex } from "@/components/dash/guild/RolePicker";
import SubscriptionEditor from "@/components/dash/guild/SubscriptionEditor";
import { useT } from "@/components/i18n/I18nProvider";
import { useSetup } from "@/components/dash/setup/useSetup";
import { msg } from "@/lib/i18n";

const STATE = {
  active: { label: msg("subscription::Active"), tone: "success" },
  canceling: { label: msg("Canceling"), tone: "warning" },
  past_due: { label: msg("Payment failed"), tone: "warning" },
  unpaid: { label: msg("Unpaid"), tone: "danger" },
  incomplete: { label: msg("Incomplete"), tone: "neutral" },
  paused: { label: msg("subscription::Paused"), tone: "neutral" },
  ended: { label: msg("subscription::Ended"), tone: "neutral" },
};

const PROBLEMS = new Set(["past_due", "unpaid", "incomplete"]);

const FILTERS = [
  { key: "all", label: msg("All"), test: () => true },
  { key: "active", label: msg("subscription::Active"), test: (s) => s.state === "active" },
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
  if (sub.state === "active") return t("Renews {date}", { date: <DateText iso={sub.currentPeriodEnd} now={now} /> });
  if (sub.state === "canceling") return t("Ends {date}", { date: <DateText iso={sub.currentPeriodEnd} now={now} /> });
  if (sub.state === "past_due") return t("Stripe is retrying the payment");
  if (sub.state === "unpaid") return t("Waiting for the member to pay");
  if (sub.state === "incomplete") return t("First payment not finished");
  if (sub.endedAt) return t("Ended {date}", { date: <DateText iso={sub.endedAt} now={now} /> });
  return t("subscription::Ended");
}

function Stat({ label, children, highlight = false, className = "" }) {
  return (
    <div className={`min-w-0 ${surfaceClass} px-5 py-5 sm:px-6 ${className}`}>
      <p className={labelClass}>{label}</p>
      <div className={`mt-2 break-words text-2xl font-black tabular-nums ${highlight ? "text-amber-300" : "text-white"}`}>{children}</div>
    </div>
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

function RolePill({ role, roleId }) {
  const hex = roleHex(role?.color);
  return (
    <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/5 px-2 py-1 text-xs font-bold text-white/70">
      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: hex }} />@{role?.name ?? roleId}
    </span>
  );
}

function onlyWhenTopmost(close) {
  return () => {
    if (document.querySelectorAll('[role="dialog"][aria-modal="true"]').length > 1) return;
    close?.();
  };
}

export default function SubscriptionsPanel({ guildId, guildName, data, roles, rolesSynced, defaultCurrency = "PLN" }) {
  const t = useT();
  const router = useRouter();
  const { confirm } = usePopup();
  const { toast } = useToast();
  const now = useNow();
  const { products, subscribers, mrr } = data;

  const [editing, setEditing] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState(null);
  const [last, setLast] = useState(null);

  const live = openId ? subscribers.find((s) => s.id === openId) ?? null : null;
  if (live && live !== last) setLast(live);
  const shown = live ?? last;

  const roleById = useMemo(() => new Map(roles.map((role) => [role.id, role])), [roles]);
  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.key, subscribers.filter(f.test).length])), [subscribers]);
  const visible = useMemo(() => {
    const test = FILTERS.find((f) => f.key === filter)?.test ?? (() => true);
    const needle = query.trim().toLowerCase();
    return subscribers.filter(
      (sub) =>
        test(sub) &&
        (!needle || [sub.product, sub.email, sub.discordUserId, sub.id].some((field) => String(field ?? "").toLowerCase().includes(needle)))
    );
  }, [subscribers, filter, query]);

  const activeCount = subscribers.filter((s) => s.state === "active" || s.state === "canceling" || s.state === "past_due").length;
  const problems = subscribers.filter((s) => PROBLEMS.has(s.state)).length;

  const patch = async (product, body, message) => {
    setBusyId(product.id);
    try {
      const response = await fetch(`/api/role-subscription-products/${product.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (result.error) toast(t("Could not update the subscription"), t.api(result.message), { type: "error" });
      else {
        toast(message, "", { type: "success" });
        router.refresh();
      }
    } catch {
      toast(t("Could not update the subscription"), t("Check your connection and try again."), { type: "error" });
    }
    setBusyId(null);
  };

  const remove = (product) =>
    confirm({
      title: t("Delete this subscription?"),
      description: t("{name} disappears from /buy and from this list. Past payments stay in your sales history.", { name: <b>{product.name}</b> }),
      confirmText: t("Delete"),
      cancelText: t("Keep it"),
      destructive: true,
      onConfirm: async () => {
        const response = await fetch(`/api/role-subscription-products/${product.id}`, { method: "DELETE" });
        const result = await response.json().catch(() => ({}));
        if (result.error) throw new Error(t.api(result.message, "Could not delete the subscription"));
        toast(t("Subscription deleted"), t("{name} is no longer for sale.", { name: product.name }));
        router.refresh();
      },
    });

  const ACTIONS = {
    cancel_at_period_end: {
      title: t("Cancel at the end of the period?"),
      body: (sub) =>
        t("The member keeps {product} and its role until {date}. Nothing is charged after that.", {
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
      body: (sub) =>
        t("The subscription ends today and the role is removed. The last payment for {product} is not refunded.", { product: <b>{sub.product}</b> }),
      confirmText: t("Cancel now"),
      destructive: true,
      done: t("Subscription canceled"),
    },
    refund_and_cancel: {
      title: t("Refund and cancel?"),
      body: (sub) =>
        t("The last payment of {amount} goes back to the member, the subscription ends today and the role is removed.", {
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
          const response = await fetch(`/api/role-subscriptions/${sub.id}`, {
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

  const footer = shown ? (
    <>
      <Button onClick={() => setOpenId(null)}>{t("Close")}</Button>
      {shown.canManage && shown.state !== "ended" && (
        <>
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

  const { start: newProduct } = useSetup("subscription");

  return (
    <div className="flex flex-col gap-6">
      <section
        aria-label={t("Subscription numbers")}
        className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 md:grid-cols-3"
      >
        <Stat label="MRR">
          {mrr.length === 0
            ? t.money(0, defaultCurrency)
            : mrr.map((row, index) => (
                <span key={row.currency} className={`block ${index > 0 ? "mt-0.5 text-base font-bold text-white/60" : ""}`}>
                  {t.money(row.amount, row.currency)}
                </span>
              ))}
        </Stat>
        <Stat label={t("SUBSCRIBERS")}>{activeCount}</Stat>
        <Stat label={t("PAYMENT PROBLEMS")} highlight={problems > 0} className="col-span-2 md:col-span-1">
          {problems}
        </Stat>
      </section>

      <section className="flex flex-col gap-4" aria-labelledby="subscription-plans">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="subscription-plans" className={labelClass}>
            {t("SUBSCRIPTIONS FOR SALE")}
          </h2>
          <Button variant="primary" onClick={newProduct}>
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
              <path d="M10 4v12M4 10h12" strokeLinecap="round" />
            </svg>
            {t("New subscription")}
          </Button>
        </div>

        {!rolesSynced && (
          <Notice tone="neutral" title={t("Role list not available yet")}>
            {t("Restart or update the quickpay bot so it can share this server's roles. Until then roles are entered by ID.")}
          </Notice>
        )}

        {products.length === 0 ? (
          <EmptyState
            title={t("No subscriptions yet")}
            action={
              <Button variant="primary" onClick={newProduct}>
                {t("Create a subscription")}
              </Button>
            }
          >
            {t("Members pay every month or year and keep a role while they do. They subscribe with /buy in {server}.", { server: guildName })}
          </EmptyState>
        ) : (
          <ul className="grid grid-cols-1 gap-3">
            {products.map((product) => (
              <li
                key={product.id}
                className={`rounded-2xl border bg-[#0d0d0f] p-5 transition-colors duration-200 ${
                  product.active ? "border-white/10 hover:border-white/20" : "border-dashed border-white/10"
                }`}
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className={`truncate text-base font-bold ${product.active ? "text-white" : "text-white/50"}`}>{product.name}</h3>
                      {!product.active && <Badge>{t("subscription::Paused")}</Badge>}
                    </div>
                    {product.description && <p className="mt-1 line-clamp-2 text-sm font-medium text-white/45">{product.description}</p>}
                    <div className="mt-3 flex flex-wrap gap-2">
                      <RolePill role={roleById.get(product.grantRoleId)} roleId={product.grantRoleId} />
                      <span className="rounded-lg bg-white/5 px-2 py-1 text-xs font-medium text-white/50">
                        {product.graceDays === 0 ? t("No grace period") : t.n(product.graceDays, "{count} day grace", "{count} days grace")}
                      </span>
                    </div>
                  </div>
                  <div className="text-left sm:text-right">
                    <p className="text-lg font-black text-white">
                      {t.money(product.monthlyPrice, product.currency)}
                      <span className="text-sm font-bold text-white/40"> / {t("month")}</span>
                    </p>
                    {product.yearlyPrice != null && (
                      <p className="text-sm font-bold text-white/60">
                        {t.money(product.yearlyPrice, product.currency)}
                        <span className="text-white/40"> / {t("year")}</span>
                      </p>
                    )}
                    <p className="text-xs font-medium text-white/35">
                      {t.n(product.subscribers, "{count} subscriber", "{count} subscribers")}
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/5 pt-4">
                  <Button size="sm" onClick={() => setEditing(product)}>
                    {t("Edit")}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    busy={busyId === product.id}
                    onClick={() => patch(product, { active: !product.active }, product.active ? t("Subscription paused") : t("Subscription back on sale"))}
                  >
                    {product.active ? t("Pause") : t("Resume sales")}
                  </Button>
                  <Button size="sm" variant="dangerGhost" className="sm:ml-auto" onClick={() => remove(product)}>
                    {t("Delete")}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-4" aria-labelledby="subscription-members">
        <h2 id="subscription-members" className={labelClass}>
          {t("SUBSCRIBERS")}
        </h2>
        {subscribers.length === 0 ? (
          <EmptyState title={t("No subscribers yet")}>{t("Subscribers show up here as soon as their first payment clears.")}</EmptyState>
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
                  placeholder={t("Subscription, email, Discord ID")}
                  aria-label={t("Search subscribers")}
                  className={`${inputClass} pl-9`}
                />
              </div>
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
              <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0d0d0f]">
                <div
                  className="hidden gap-4 border-b border-white/10 px-5 py-3 font-mono text-[10px] tracking-[0.25em] text-white/45 md:grid md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1.3fr)_9rem]"
                  aria-hidden="true"
                >
                  <span>{t("SUBSCRIPTION")}</span>
                  <span>{t("PRICE")}</span>
                  <span>{t("MEMBER")}</span>
                  <span>{t("STATUS")}</span>
                </div>
                <ul className="divide-y divide-white/5">
                  {visible.map((sub) => (
                    <li
                      key={sub.id}
                      className="relative flex flex-col gap-3 px-4 py-4 transition-colors duration-200 hover:bg-white/[0.03] sm:px-5 md:grid md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1.3fr)_9rem] md:items-center md:gap-4"
                    >
                      <div className="flex min-w-0 items-start justify-between gap-3 md:block">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => setOpenId(sub.id)}
                            className="max-w-full cursor-pointer truncate text-left text-sm font-bold text-white outline-none after:absolute after:inset-0 after:rounded-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-[#b66dff]/50"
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
                      <p className="text-sm font-black text-white md:font-bold">
                        {t.money(sub.amount, sub.currency)}
                        <span className="font-medium text-white/40"> / {t(per(sub.interval))}</span>
                      </p>
                      <div className="flex min-w-0 flex-col gap-0.5">
                        {sub.email && (
                          <span className="flex min-w-0 items-center gap-1">
                            <span className="truncate text-xs font-medium text-white/70">{sub.email}</span>
                            <CopyButton value={sub.email} label={t("Copy email")} className="relative z-10" />
                          </span>
                        )}
                        <span className="flex min-w-0 items-center gap-1">
                          <span className="truncate font-mono text-[11px] text-white/45">{sub.discordUserId}</span>
                          <CopyButton value={sub.discordUserId} label={t("Copy Discord user ID")} className="relative z-10" />
                        </span>
                      </div>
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
          {t("Every payment also shows under Orders and on the {link}. Buyer emails and the cancel and refund actions are only available to the account that receives the payments.", {
            link: (
              <Link href="/dash/sales" className={textLinkClass}>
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
                <p className="truncate text-base font-bold text-white">{shown.product}</p>
                <p className="mt-0.5 text-2xl font-black text-white">
                  {t.money(shown.amount, shown.currency)}
                  <span className="text-base font-bold text-white/40"> / {t(per(shown.interval))}</span>
                </p>
              </div>
              <StateBadge state={shown.state} />
            </div>
            {shown.state === "past_due" && (
              <Notice tone="warning" title={t("The last renewal failed")}>
                {t("Stripe retries the payment on its own. The member keeps the role until the grace period ends.")}
              </Notice>
            )}
            <dl className="divide-y divide-white/5">
              <DetailRow label={t("NEXT")}>
                <NextLine sub={shown} now={now} />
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
              <DetailRow label={t("DISCORD ID")}>
                <span className="flex min-w-0 items-center gap-1">
                  <span className="truncate font-mono text-xs">{shown.discordUserId}</span>
                  <CopyButton value={shown.discordUserId} label={t("Copy Discord user ID")} />
                </span>
              </DetailRow>
              <DetailRow label="ID">
                <span className="flex min-w-0 items-center gap-1">
                  <span className="truncate font-mono text-xs text-white/60">{shown.id}</span>
                  <CopyButton value={shown.id} label={t("Copy subscription ID")} />
                </span>
              </DetailRow>
            </dl>
            {!shown.canManage && shown.state !== "ended" && (
              <p className="text-xs font-medium text-white/40">{t("Only the account that receives these payments can cancel or refund it.")}</p>
            )}
          </div>
        )}
      </Modal>

      <SubscriptionEditor
        open={editing !== null}
        guildId={guildId}
        product={editing}
        roles={roles}
        rolesSynced={rolesSynced}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          router.refresh();
        }}
      />
    </div>
  );
}
