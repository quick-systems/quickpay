"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState } from "react";

import Modal from "@/components/ui/Modal";
import { Badge, Button, Field, Switch, inputClass as fieldClass } from "@/components/ui/controls";
import { DailyBars } from "@/components/dash/ui";
import usePagePopover from "@/components/dash/nav/usePagePopover";
import { usePopup } from "@/components/PopupContext";
import { useToast } from "@/components/ToastContext";
import { useT } from "@/components/i18n/I18nProvider";
import { MAX_QUANTITY, MAX_STOCK, availabilityOf } from "@/lib/button-schedule";

// Website product management next to the product list: search and filters, selection with bulk actions, the
// switch that turns a product on or off, stock, quantity and schedule options, duplication and how each product
// sold. Every limit is enforced on the server; this only shows it and explains a refusal.

const STATUSES = ["all", "active", "inactive", "scheduled", "sold_out"];

/** How a product's status reads in the list: active, inactive, scheduled (before its start), ended or sold_out. */
export function productStatus(button, now = new Date()) {
  const left = button.stockLimit === null || button.stockLimit === undefined ? null : Math.max(0, button.stockLimit - (button.stockTaken ?? 0));
  const availability = availabilityOf(button, { now, left });
  if (availability === "not_yet") return { key: "scheduled", left };
  if (availability === "available") return { key: "active", left };
  return { key: availability, left };
}

/** The list the panel shows after search and filters, and the products picked for a bulk action. */
export function useProductList(buttons) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [kind, setKind] = useState("all");
  const [picked, setPicked] = useState(() => new Set());
  const [chartFor, setChartFor] = useState(null);
  // Recurring products exist only where a button can carry a billing interval; the filter shows only then.
  const hasKinds = buttons.some((button) => button.interval !== undefined && button.interval !== null);

  const visible = useMemo(() => {
    const words = query.trim().toLowerCase();
    return buttons.filter((button) => {
      if (words && !`${button.name} ${button.pageSlug ?? ""} ${button.id}`.toLowerCase().includes(words)) return false;
      if (kind === "recurring" && !button.interval) return false;
      if (kind === "one_time" && button.interval) return false;
      if (status === "all") return true;
      const { key } = productStatus(button);
      if (status === "inactive") return key === "inactive" || key === "ended";
      return key === status;
    });
  }, [buttons, query, status, kind]);

  const known = new Set(buttons.map((button) => button.id));
  const selected = [...picked].filter((id) => known.has(id));
  const toggle = (id) =>
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const allPicked = visible.length > 0 && visible.every((button) => picked.has(button.id));
  const toggleAll = () => setPicked(allPicked ? new Set() : new Set(visible.map((button) => button.id)));
  const clear = () => setPicked(new Set());

  return { query, setQuery, status, setStatus, kind, setKind, hasKinds, visible, selected, picked, toggle, toggleAll, allPicked, clear, chartFor, setChartFor };
}

/** How each product sold over the plan's analytics window, read once per list change. */
export function useProductStats(websiteId, version) {
  const [stats, setStats] = useState(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/websites/${encodeURIComponent(websiteId)}/buttons/stats`)
      .then((response) => response.json())
      .then((data) => {
        if (live && !data.error) setStats(data);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [websiteId, version]);
  return stats;
}

async function send(url, method, body) {
  const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return response.json().catch(() => ({ error: true }));
}

// A refusal from the server, with the plan that unlocks it when the message does not name it already.
function withUpgrade(t, data, message) {
  return data?.upgrade?.name && !String(data.message ?? "").includes(data.upgrade.name) ? `${message} ${t("Available on {plan}.", { plan: data.upgrade.name })}` : message;
}

function statusLabel(t, key) {
  if (key === "active") return t("Active");
  if (key === "inactive") return t("Off");
  if (key === "scheduled") return t("Scheduled");
  if (key === "ended") return t("Ended");
  if (key === "sold_out") return t("Sold out");
  return t("All products");
}

export function ProductToolbar({ websiteId, list, features, total }) {
  const t = useT();
  const router = useRouter();
  const { confirm } = usePopup();
  const { toast } = useToast();
  const [busy, setBusy] = useState(null);
  const [scheduling, setScheduling] = useState(false);
  const count = list.selected.length;

  const run = async (action, extra = {}) => {
    setBusy(action);
    let data;
    try {
      data = await send(`/api/websites/${encodeURIComponent(websiteId)}/buttons/bulk`, "POST", { action, ids: list.selected, ...extra });
    } catch {
      data = { error: true, message: t("Could not reach quickpay. Check your connection and try again.") };
    }
    setBusy(null);
    if (data.error) {
      toast(t("Nothing changed"), withUpgrade(t, data, t.api(data.message, "Could not update the products. Try again.")), { type: "error" });
      return false;
    }
    toast(t("Products updated"), t.n(data.updated ?? data.deleted ?? 0, "{count} product changed.", "{count} products changed."), { type: "success" });
    list.clear();
    router.refresh();
    return true;
  };

  const remove = () =>
    confirm({
      title: t.n(count, "Delete {count} product?", "Delete {count} products?"),
      description: t("Their snippets and pages stop working, and checkouts still open for them are closed. Sales stay in your history. This cannot be undone."),
      confirmText: t("Delete"),
      cancelText: t("Keep them"),
      destructive: true,
      onConfirm: async () => {
        await run("delete", { confirm: true });
      },
    });

  return (
    <div className="mb-3 flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-w-0 flex-1 basis-56">
          <span className="sr-only">{t("Search products")}</span>
          <input
            type="search"
            value={list.query}
            onChange={(event) => list.setQuery(event.target.value)}
            placeholder={t("Search by name or page")}
            className={fieldClass}
          />
        </label>
        <label>
          <span className="sr-only">{t("Status")}</span>
          <select value={list.status} onChange={(event) => list.setStatus(event.target.value)} className={fieldClass}>
            {STATUSES.map((key) => (
              <option key={key} value={key}>
                {statusLabel(t, key)}
              </option>
            ))}
          </select>
        </label>
        {list.hasKinds && (
          <label>
            <span className="sr-only">{t("Billing")}</span>
            <select value={list.kind} onChange={(event) => list.setKind(event.target.value)} className={fieldClass}>
              <option value="all">{t("One-time and recurring")}</option>
              <option value="one_time">{t("One-time")}</option>
              <option value="recurring">{t("Recurring")}</option>
            </select>
          </label>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-qp-hint text-qp-text-2">
        <label className="inline-flex items-center gap-2">
          <input type="checkbox" checked={list.allPicked} onChange={list.toggleAll} disabled={list.visible.length === 0} className="h-4 w-4 accent-qp-accent" />
          {count > 0 ? t.n(count, "{count} selected", "{count} selected") : t("Select all shown")}
        </label>
        {list.visible.length !== total && <span>{t("Showing {shown} of {total}", { shown: list.visible.length, total })}</span>}
        {count > 0 && (
          <div className="qp-dash-enter ml-auto flex flex-wrap gap-1.5">
            <Button size="sm" busy={busy === "activate"} disabled={Boolean(busy)} onClick={() => run("activate")}>
              {t("Switch on")}
            </Button>
            <Button size="sm" busy={busy === "deactivate"} disabled={Boolean(busy)} onClick={() => run("deactivate")}>
              {t("Switch off")}
            </Button>
            <Button size="sm" disabled={Boolean(busy)} onClick={() => setScheduling(true)}>
              {t("Schedule")}
            </Button>
            <Button size="sm" variant="dangerGhost" disabled={Boolean(busy)} onClick={remove}>
              {t("Delete")}
            </Button>
          </div>
        )}
      </div>
      {scheduling && (
        <ScheduleModal
          title={t.n(count, "Schedule {count} product", "Schedule {count} products")}
          features={features}
          initial={{ publishAt: null, unpublishAt: null }}
          onClose={() => setScheduling(false)}
          onSave={async (dates) => {
            if (await run("schedule", dates)) setScheduling(false);
          }}
        />
      )}
    </div>
  );
}

const pad = (value) => String(value).padStart(2, "0");

/** An ISO time as a datetime-local value in the seller's own time zone. */
function localInput(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const fromLocal = (value) => (value ? new Date(value).toISOString() : null);

function ProBadge({ features }) {
  const t = useT();
  if (features?.advancedProducts) return null;
  return <Badge tone="accent">{features?.upgrade ? t("{plan} plan", { plan: features.upgrade }) : t("Higher plan")}</Badge>;
}

function DateFields({ publishAt, unpublishAt, onChange, locked }) {
  const t = useT();
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label={t("On sale from")} optional hint={t("Empty: on sale right away.")}>
        {({ id }) => (
          <input id={id} type="datetime-local" value={publishAt} disabled={locked && !publishAt} onChange={(event) => onChange({ publishAt: event.target.value })} className={fieldClass} />
        )}
      </Field>
      <Field label={t("On sale until")} optional hint={t("Empty: no end.")}>
        {({ id }) => (
          <input id={id} type="datetime-local" value={unpublishAt} disabled={locked && !unpublishAt} onChange={(event) => onChange({ unpublishAt: event.target.value })} className={fieldClass} />
        )}
      </Field>
    </div>
  );
}

function ScheduleModal({ title, features, initial, onClose, onSave }) {
  const t = useT();
  const [dates, setDates] = useState({ publishAt: localInput(initial.publishAt), unpublishAt: localInput(initial.unpublishAt) });
  const [busy, setBusy] = useState(false);
  const locked = !features?.advancedProducts;
  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      size="sm"
      title={title}
      description={t("Before the start and after the end, the products take no new checkouts and their pages say so. They stay switched on.")}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t("Cancel")}
          </Button>
          <Button
            variant="primary"
            busy={busy}
            onClick={async () => {
              setBusy(true);
              await onSave({ publishAt: fromLocal(dates.publishAt), unpublishAt: fromLocal(dates.unpublishAt) });
              setBusy(false);
            }}
          >
            {t("Save")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {locked && (
          <p className="flex flex-wrap items-center gap-2 text-qp-hint text-qp-text-2">
            <ProBadge features={features} />
            {t("Scheduling is an advanced product option. You can still clear a schedule.")}
          </p>
        )}
        <DateFields publishAt={dates.publishAt} unpublishAt={dates.unpublishAt} locked={locked} onChange={(next) => setDates((current) => ({ ...current, ...next }))} />
      </div>
    </Modal>
  );
}

export function ProductOptionsModal({ button, features, onClose }) {
  const t = useT();
  const router = useRouter();
  const { toast } = useToast();
  const [stockLimit, setStockLimit] = useState(button.stockLimit === null || button.stockLimit === undefined ? "" : String(button.stockLimit));
  const [maxQuantity, setMaxQuantity] = useState(button.maxQuantity ? String(button.maxQuantity) : "1");
  const [dates, setDates] = useState({ publishAt: localInput(button.publishAt), unpublishAt: localInput(button.unpublishAt) });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const locked = !features?.advancedProducts;
  const used = button.stockTaken ?? 0;

  const save = async () => {
    setBusy(true);
    setError(null);
    const body = {
      stockLimit: stockLimit.trim() === "" ? null : Number(stockLimit),
      publishAt: fromLocal(dates.publishAt),
      unpublishAt: fromLocal(dates.unpublishAt),
      ...(button.tip ? {} : { maxQuantity: Number(maxQuantity) || 1 }),
    };
    let data;
    try {
      data = await send(`/api/buttons/${encodeURIComponent(button.id)}/settings`, "PATCH", body);
    } catch {
      data = { error: true, message: t("Could not reach quickpay. Check your connection and try again.") };
    }
    setBusy(false);
    if (data.error) {
      setError(withUpgrade(t, data, t.api(data.message, "Could not save the options. Try again.")));
      return;
    }
    toast(t("Options saved"), t("{name} sells with the new options from now on.", { name: button.name }), { type: "success" });
    onClose();
    router.refresh();
  };

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      size="md"
      title={t("Selling options")}
      description={t("Stock, how many one buyer can take and when {name} is on sale. Checkouts already paid are never changed.", { name: button.name })}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t("Cancel")}
          </Button>
          <Button variant="primary" onClick={save} busy={busy}>
            {t("Save changes")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field
          label={t("Stock")}
          optional
          hint={
            stockLimit.trim() === ""
              ? t("Empty: unlimited. Every plan can track stock.")
              : t("{used} sold or held in open checkouts so far. Raise the number to restock.", { used })
          }
        >
          {({ id }) => (
            <input id={id} type="number" min={0} max={MAX_STOCK} step={1} inputMode="numeric" value={stockLimit} onChange={(event) => setStockLimit(event.target.value)} className={`${fieldClass} tabular-nums`} />
          )}
        </Field>
        {!button.tip && (
          <Field
            label={
              <span className="inline-flex items-center gap-2">
                {t("Quantity per order")} <ProBadge features={features} />
              </span>
            }
            hint={locked ? t("Buyers pick a quantity on higher plans. You can still set it back to 1.") : t("Buyers pick how many they take, up to this number.")}
          >
            {({ id }) => (
              <input
                id={id}
                type="number"
                min={1}
                max={MAX_QUANTITY}
                step={1}
                inputMode="numeric"
                value={maxQuantity}
                disabled={locked && !(button.maxQuantity > 1)}
                onChange={(event) => setMaxQuantity(event.target.value)}
                className={`${fieldClass} tabular-nums`}
              />
            )}
          </Field>
        )}
        <div className="flex flex-col gap-2">
          <p className="inline-flex items-center gap-2 text-sm font-semibold text-qp-text">
            {t("Sale window")} <ProBadge features={features} />
          </p>
          <DateFields publishAt={dates.publishAt} unpublishAt={dates.unpublishAt} locked={locked} onChange={(next) => setDates((current) => ({ ...current, ...next }))} />
        </div>
        {error && (
          <p role="alert" className="rounded-qp-control border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-300">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}

const STATUS_TONES = { inactive: "neutral", scheduled: "accent", ended: "neutral", sold_out: "warning" };

/** The checkbox that picks a product for a bulk action, at the left of its row and level with its name. */
export function ProductRowSelect({ button, list }) {
  const t = useT();
  return (
    <label className="-m-2 inline-flex cursor-pointer p-2 pt-[0.7rem] max-md:-m-3 max-md:p-3 max-md:pt-[0.95rem]">
      <input type="checkbox" checked={list.picked.has(button.id)} onChange={() => list.toggle(button.id)} className="h-4 w-4 accent-qp-accent" />
      <span className="sr-only">{t("Select {name}", { name: button.name })}</span>
    </label>
  );
}

/** The status badges and sales numbers under a product's name. */
export function ProductRowMeta({ button, stats }) {
  const t = useT();
  const perf = stats?.products?.[button.id];
  const status = productStatus(button);
  const tone = STATUS_TONES[status.key];
  const scheduled = status.key === "scheduled" && button.publishAt;
  const ends = status.key !== "ended" && button.unpublishAt;
  const left = status.left !== null && status.key !== "sold_out";
  const several = button.maxQuantity > 1 && !button.tip;
  if (!(tone || scheduled || ends || left || several || perf)) return null;
  return (
    <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 text-qp-hint text-qp-text-3">
      {tone && <Badge tone={tone}>{statusLabel(t, status.key)}</Badge>}
      {scheduled && <span>{t("From {date}", { date: t.date(button.publishAt, { dateStyle: "medium", timeStyle: "short" }) })}</span>}
      {ends && <span>{t("Until {date}", { date: t.date(button.unpublishAt, { dateStyle: "medium", timeStyle: "short" }) })}</span>}
      {left && <span className="tabular-nums">{t.n(status.left, "{count} left", "{count} left")}</span>}
      {several && <span>{t("Up to {count} per order", { count: button.maxQuantity })}</span>}
      {perf && (
        <span className="tabular-nums" title={t("Last {days} days", { days: stats.days })}>
          {t.n(perf.sales, "{count} sale", "{count} sales")}
          {perf.gross.length > 0 && <> · {perf.gross.map((line) => t.money(line.amount, line.currency)).join(" + ")}</>}
          {perf.refunds > 0 && <> · {t.n(perf.refunds, "{count} refund", "{count} refunds")}</>}
          {perf.lastSaleAt && <> · {t("last {when}", { when: t.relative(perf.lastSaleAt) })}</>}
        </span>
      )}
    </div>
  );
}

function fillDays(daily, days, currency) {
  const byDay = new Map(daily.filter((row) => row.currency === currency).map((row) => [row.day, row]));
  const out = [];
  const today = new Date();
  for (let index = days - 1; index >= 0; index--) {
    const date = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - index)).toISOString().slice(0, 10);
    const row = byDay.get(date);
    out.push({ date, amount: row ? row.amount : 0, count: row ? row.sales : 0 });
  }
  return out;
}

/** Turns one product on or off. */
export function ProductRowSwitch({ button }) {
  const t = useT();
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const active = button.active !== false;

  const switchTo = async (on) => {
    setBusy(true);
    let data;
    try {
      data = await send(`/api/buttons/${encodeURIComponent(button.id)}/settings`, "PATCH", { active: on });
    } catch {
      data = { error: true, message: t("Could not reach quickpay. Check your connection and try again.") };
    }
    setBusy(false);
    if (data.error) return toast(on ? t("Not switched on") : t("Not switched off"), withUpgrade(t, data, t.api(data.message, "Could not save the options. Try again.")), { type: "error" });
    toast(
      on ? t("Product switched on") : t("Product switched off"),
      on ? t("{name} takes checkouts again.", { name: button.name }) : t("{name} takes no new checkouts. Paid sales stay.", { name: button.name }),
      { type: "success" }
    );
    router.refresh();
  };

  return (
    <span className="inline-flex items-center gap-2 text-qp-hint font-medium text-qp-text-2">
      <Switch size="sm" on={active} disabled={busy} onChange={switchTo} label={active ? t("Switch {name} off", { name: button.name }) : t("Switch {name} on", { name: button.name })} />
      <span aria-hidden="true" className="max-sm:hidden">
        {active ? t("On") : t("Off")}
      </span>
    </span>
  );
}

const MENU_ITEM =
  "flex min-h-[var(--qp-hit-md)] w-full cursor-pointer flex-col items-start justify-center rounded-qp-small px-3 py-2 text-left text-sm font-medium text-qp-text outline-none transition-colors duration-150 hover:bg-white/[0.06] focus-visible:bg-white/[0.08] disabled:cursor-not-allowed disabled:text-qp-text-3 disabled:hover:bg-transparent";

/**
 * What a seller needs less often than Edit, Embed and Page: options, a copy, the daily chart, the id for the API and
 * Delete. The menu is placed by the box of actions around it, so it stays on the screen at any width.
 */
export function ProductRowMenu({ button, features, list, onDelete }) {
  const t = useT();
  const router = useRouter();
  const { toast } = useToast();
  const menuId = useId();
  const { open, setOpen, container, toggle } = usePagePopover();
  const [busy, setBusy] = useState(false);
  const [options, setOptions] = useState(false);
  const charted = list.chartFor === button.id;
  const charts = Boolean(features?.advancedAnalytics);

  const duplicate = async () => {
    setBusy(true);
    let data;
    try {
      data = await send(`/api/buttons/${encodeURIComponent(button.id)}/duplicate`, "POST");
    } catch {
      data = { error: true, message: t("Could not reach quickpay. Check your connection and try again.") };
    }
    setBusy(false);
    if (data.error) return toast(t("Not duplicated"), withUpgrade(t, data, t.api(data.message, "Could not duplicate the product. Try again.")), { type: "error" });
    toast(t("Product duplicated"), t("{name} is ready to edit.", { name: data.button.name }), { type: "success" });
    router.refresh();
  };

  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(button.id);
      toast(t("Copied"), button.id, { type: "success" });
    } catch {
      toast(t("Could not copy"), button.id, { type: "error" });
    }
  };

  // The focus goes back to the button first: a dialog opened from here returns it there when it closes.
  const pick = (action) => {
    setOpen(false);
    toggle.current?.focus();
    action();
  };

  return (
    <div ref={container}>
      <Button ref={toggle} size="sm" busy={busy} aria-expanded={open} aria-controls={menuId} aria-label={t("More for {name}", { name: button.name })} onClick={() => setOpen(!open)}>
        {t("More")}
        <svg viewBox="0 0 12 8" className={`h-2 w-3 transition-transform duration-150 motion-reduce:transition-none ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m1.5 1.5 4.5 5 4.5-5" />
        </svg>
      </Button>
      {open && (
        <div id={menuId} className="qp-menu-in absolute right-0 top-[calc(100%+6px)] z-30 w-56 rounded-qp-control border border-qp-line bg-qp-raised p-1 shadow-xl shadow-black/50">
          <button type="button" className={MENU_ITEM} onClick={() => pick(() => setOptions(true))}>
            {t("Options")}
          </button>
          <button type="button" className={MENU_ITEM} onClick={() => pick(duplicate)}>
            {t("Duplicate")}
          </button>
          <button type="button" className={MENU_ITEM} disabled={!charts} aria-expanded={charts ? charted : undefined} onClick={() => pick(() => list.setChartFor(charted ? null : button.id))}>
            {t("Daily chart")}
            {!charts && <span className="text-qp-hint font-normal">{t("Daily charts per product come with {plan}.", { plan: features?.analyticsUpgrade ?? "Pro" })}</span>}
          </button>
          <button type="button" className={MENU_ITEM} onClick={() => pick(copyId)}>
            {t("Copy product ID")}
          </button>
          <div className="mx-3 my-1 border-t border-qp-line" />
          <button type="button" className={`${MENU_ITEM} text-red-300!`} onClick={() => pick(onDelete)}>
            {t("Delete")}
          </button>
        </div>
      )}
      {options && <ProductOptionsModal button={button} features={features} onClose={() => setOptions(false)} />}
    </div>
  );
}

/** One product's sales per day over the analytics window (advanced analytics), under its row while open. */
export function ProductRowChart({ websiteId, button, list, stats }) {
  const t = useT();
  const [chart, setChart] = useState(null);
  const [failed, setFailed] = useState(null);
  const open = list.chartFor === button.id;

  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    fetch(`/api/websites/${encodeURIComponent(websiteId)}/buttons/stats?button=${encodeURIComponent(button.id)}`)
      .then((response) => response.json())
      .then((data) => {
        if (!live) return;
        if (data.error) setFailed(data.message || "Could not load the chart. Try again.");
        else setChart(data);
      })
      .catch(() => live && setFailed("Could not load the chart. Try again."));
    return () => {
      live = false;
    };
  }, [open, websiteId, button.id]);

  if (!open) return null;
  const currency = stats?.products?.[button.id]?.gross?.[0]?.currency ?? button.currency;
  return (
    <div className="qp-dash-enter mt-4 min-w-0 rounded-qp-control bg-black/30 p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-qp-text">{t("Daily chart")}</p>
        <Button size="sm" onClick={() => list.setChartFor(null)}>
          {t("Hide")}
        </Button>
      </div>
      {failed ? (
        <p role="alert" className="text-sm font-medium text-red-300">
          {t.api(failed, "Could not load the chart. Try again.")}
        </p>
      ) : chart ? (
        <DailyBars t={t} days={fillDays(chart.daily, chart.days, currency)} currency={currency} label={t("Daily sales of {name}", { name: button.name })} />
      ) : (
        <p className="text-qp-hint text-qp-text-3">{t("Loading")}</p>
      )}
    </div>
  );
}
