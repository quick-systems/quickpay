"use client";

import { useState } from "react";

import Modal from "@/components/ui/Modal";
import { Badge, Button, CopyButton, EmptyState, Field, inputClass } from "@/components/ui/controls";
import { GoalLanguageField } from "@/components/dash/LanguageField";
import { labelClass, segmentClass, segmentGroupClass } from "@/components/ui/styles";
import ColorPicker from "@/components/ui/ColorPicker";
import { usePopup } from "@/components/PopupContext";
import { useToast } from "@/components/ToastContext";
import OverlayPreview from "@/components/dash/tips/OverlayPreview";
import { useSetup } from "@/components/dash/setup/useSetup";
import { useT } from "@/components/i18n/I18nProvider";
import { CURRENCY_CODES, ZERO_DECIMAL } from "@/lib/currencies";
import { msg } from "@/lib/i18n";
import { GOAL_LABEL_MAX } from "@/lib/overlay-settings";

const TITLE_MAX = 80;
const NO_LOOK = { label: "", accent: "", background: "", text: "" };

function goalStatus(progress) {
  if (progress.reached) return { tone: "success", label: msg("goal::Reached") };
  if (progress.ended) return { tone: "neutral", label: msg("goal::Ended") };
  return { tone: "accent", label: msg("goal::Active") };
}

const DATE = { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" };

function ProgressBar({ percent, reached }) {
  return (
    <div className="h-2.5 overflow-hidden rounded-full bg-white/[0.08]" role="presentation">
      <div
        className={`h-full rounded-full transition-[width] duration-700 ease-out motion-reduce:transition-none ${reached ? "bg-gradient-to-r from-emerald-600 to-emerald-300" : "bg-gradient-to-r from-qp-accent-strong to-qp-accent"}`}
        style={{ width: `${Math.min(100, Math.max(percent, percent > 0 ? 1.5 : 0))}%` }}
      />
    </div>
  );
}

function blankGoal(currency) {
  return { title: "", targetAmount: "", currency, deadline: "", buttonIds: [], guildProductIds: [], period: "", timezone: "", locale: null, look: NO_LOOK };
}

function formFromGoal(goal) {
  return {
    title: goal.title,
    targetAmount: Number(goal.targetAmount).toFixed(ZERO_DECIMAL.has(goal.currency) ? 0 : 2),
    currency: goal.currency,
    deadline: goal.deadline ? goal.deadline.slice(0, 10) : "",
    buttonIds: goal.buttonIds,
    guildProductIds: goal.guildProductIds,
    period: goal.period ?? "",
    timezone: goal.timezone ?? "",
    locale: goal.locale ?? null,
    look: { ...NO_LOOK, ...Object.fromEntries(Object.entries(goal.look ?? {}).map(([key, value]) => [key, value ?? ""])) },
  };
}

// The look is sent as stored when it is not changed, so a seller without Pro can still edit everything else.
function lookBody(look) {
  const clean = Object.fromEntries(Object.entries(look).map(([key, value]) => [key, String(value ?? "").trim() || null]));
  return Object.values(clean).some(Boolean) ? clean : null;
}

function zones(current) {
  let local = null;
  try {
    local = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    local = null;
  }
  return [...new Set([local, current].filter((zone) => zone && zone !== "UTC"))];
}

function productLabel(product, t) {
  if (product.tip) return t("Pay what you want");
  return t.money(product.price, product.currency);
}

function GoalModal({ goal, products, onClose, onSaved, plan = { pro: false, upgrade: null } }) {
  const t = useT();
  const { toast } = useToast();
  const all = [...products.buttons.map((p) => ({ ...p, kind: "buttonIds" })), ...products.guildProducts.map((p) => ({ ...p, kind: "guildProductIds" }))];
  const firstCurrency = all.find((p) => p.tip)?.currency ?? all[0]?.currency ?? "EUR";
  const [form, setForm] = useState(() => (goal ? formFromGoal(goal) : blankGoal(firstCurrency)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const update = (patch) => {
    setForm((current) => ({ ...current, ...patch }));
    setError(null);
  };

  const matching = all.filter((product) => product.currency === form.currency);
  const groups = new Map();
  for (const product of matching) {
    const key = `${product.kind}:${product.placeId}`;
    if (!groups.has(key)) groups.set(key, { place: product.place, kind: product.kind, items: [] });
    groups.get(key).items.push(product);
  }
  const selected = (product) => form[product.kind].includes(product.id);
  const toggle = (product) =>
    update({ [product.kind]: selected(product) ? form[product.kind].filter((id) => id !== product.id) : [...form[product.kind], product.id] });
  const linked = form.buttonIds.length + form.guildProductIds.length;

  const save = async () => {
    if (busy) return;
    if (!form.title.trim()) return setError(t("Give the goal a title."));
    if (!linked) return setError(t("Link at least one product, so its sales count towards the goal."));
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(goal ? `/api/goals/${encodeURIComponent(goal.id)}` : "/api/goals", {
        method: goal ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, deadline: form.deadline || null, period: form.period || null, timezone: form.timezone || null, look: lookBody(form.look) }),
      });
      const data = await response.json().catch(() => ({ error: true }));
      if (data.error) {
        setError(t.api(data.message, "Could not save the goal. Try again."));
      } else {
        toast(goal ? t("Goal updated") : t("Goal created"), data.goal.title, { type: "success" });
        onSaved(data.goal);
      }
    } catch {
      setError(t("Could not reach quickpay. Check your connection and try again."));
    }
    setBusy(false);
  };

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      size="md"
      title={goal ? t("Edit goal") : t("New goal")}
      description={t("Paid sales of the linked products count towards the goal from the day you create it. Refunds are taken off again.")}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t("Cancel")}
          </Button>
          <Button variant="primary" onClick={save} busy={busy}>
            {goal ? t("Save changes") : t("Create goal")}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <Field label={t("Title")} counter={`${form.title.length}/${TITLE_MAX}`}>
          {({ id }) => (
            <input
              id={id}
              data-autofocus
              value={form.title}
              maxLength={TITLE_MAX}
              placeholder={t("New microphone")}
              autoComplete="off"
              onChange={(event) => update({ title: event.target.value })}
              className={inputClass}
            />
          )}
        </Field>
        <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
          <Field label={t("Target")}>
            {({ id }) => (
              <input
                id={id}
                value={form.targetAmount}
                inputMode="decimal"
                autoComplete="off"
                placeholder={ZERO_DECIMAL.has(form.currency) ? "50000" : "500"}
                onChange={(event) => update({ targetAmount: event.target.value })}
                className={`${inputClass} tabular-nums`}
              />
            )}
          </Field>
          <Field label={t("Currency")}>
            {({ id }) => (
              <select
                id={id}
                value={form.currency}
                onChange={(event) => update({ currency: event.target.value, buttonIds: [], guildProductIds: [] })}
                className={`${inputClass} cursor-pointer [&>option]:bg-qp-surface`}
              >
                {CURRENCY_CODES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
        <Field label={t("End date")} optional hint={t("The goal stops counting after this day (UTC). Leave it empty to keep it open.")}>
          {({ id, describedBy }) => (
            <input
              id={id}
              type="date"
              value={form.deadline}
              aria-describedby={describedBy}
              onChange={(event) => update({ deadline: event.target.value })}
              className={`${inputClass} [color-scheme:dark]`}
            />
          )}
        </Field>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-start">
          <div className="flex min-w-0 flex-col gap-1.5">
            <p className="text-sm font-semibold text-qp-text">{t("Repeats")}</p>
            <div role="radiogroup" aria-label={t("Repeats")} className={segmentGroupClass}>
              {[
                ["", t("Once")],
                ["month", t("Every month")],
              ].map(([key, name]) => (
                <button key={key || "once"} type="button" role="radio" aria-checked={form.period === key} onClick={() => update({ period: key })} className={`flex-1 ${segmentClass(form.period === key)}`}>
                  {name}
                </button>
              ))}
            </div>
            <p className="text-qp-hint text-qp-text-3">{t("A monthly goal starts again from zero on the 1st of every month.")}</p>
          </div>
          {form.period === "month" && (
            <Field label={t("Time zone for the reset")}>
              {({ id }) => (
                <select id={id} value={form.timezone} onChange={(event) => update({ timezone: event.target.value })} className={`${inputClass} cursor-pointer [&>option]:bg-qp-surface`}>
                  <option value="">UTC</option>
                  {zones(form.timezone).map((zone) => (
                    <option key={zone} value={zone}>
                      {zone}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}
        </div>

        <GoalLanguageField value={form.locale} onChange={(locale) => update({ locale })} disabled={busy} />

        <fieldset disabled={!plan.pro} className="flex min-w-0 flex-col gap-3 border-t border-white/[0.06] pt-4">
          <legend className="flex items-center gap-2 pr-2 text-sm font-semibold text-qp-text">
            {t("Look of the bar")}
            {!plan.pro && <Badge tone="accent">{t("Pro and Network")}</Badge>}
          </legend>
          {!plan.pro && <p className="text-qp-hint text-qp-text-2">{t("A custom label and colors come with the {plan} plan. A look saved before is kept and comes back when you upgrade.", { plan: plan.upgrade ?? "Pro" })}</p>}
          <Field label={t("Label above the title")} optional counter={`${form.look.label.length}/${GOAL_LABEL_MAX}`}>
            {({ id }) => (
              <input
                id={id}
                value={form.look.label}
                maxLength={GOAL_LABEL_MAX}
                autoComplete="off"
                placeholder={t("Monthly server costs")}
                onChange={(event) => update({ look: { ...form.look, label: event.target.value } })}
                className={inputClass}
              />
            )}
          </Field>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <ColorPicker label={t("Accent")} value={form.look.accent} placeholder="#b66dff" onChange={(accent) => update({ look: { ...form.look, accent } })} hexOnly disabled={!plan.pro} recentKey="overlay" />
            <ColorPicker
              label={t("Card background")}
              value={form.look.background}
              placeholder="#0d0d0feb"
              onChange={(background) => update({ look: { ...form.look, background } })}
              alpha
              hexOnly
              disabled={!plan.pro}
              recentKey="overlay"
            />
            <ColorPicker label={t("Text")} value={form.look.text} placeholder="#ffffff" onChange={(text) => update({ look: { ...form.look, text } })} hexOnly disabled={!plan.pro} recentKey="overlay" />
          </div>
        </fieldset>

        <fieldset className="flex min-w-0 flex-col gap-2">
          <legend className="mb-1 flex w-full items-baseline justify-between gap-3 text-sm font-semibold text-qp-text">
            <span>{t("Counts sales of")}</span>
            <span className="text-qp-hint font-normal tabular-nums text-qp-text-3">{t("{count} linked", { count: linked })}</span>
          </legend>
          {matching.length === 0 ? (
            <p className="rounded-qp-control border border-dashed border-qp-line px-4 py-5 text-center text-sm text-qp-text-3">
              {t("You sell nothing in {currency} yet. Pick another currency, or create a tip product first.", { currency: form.currency })}
            </p>
          ) : (
            <div className="flex max-h-72 flex-col gap-3 overflow-y-auto pr-1 qp-scroll">
              {[...groups.values()].map((group) => (
                <div key={`${group.kind}:${group.place}`} className="flex flex-col gap-1.5">
                  <p className={labelClass}>
                    {group.kind === "buttonIds" ? t("Website") : "Discord"}: {group.place}
                  </p>
                  {group.items.map((product) => (
                    <label
                      key={product.id}
                      className={`flex cursor-pointer items-center gap-3 rounded-qp-control border px-3 py-2.5 transition-colors duration-200 ${
                        selected(product) ? "border-qp-accent/50 bg-qp-accent-strong/15" : "border-qp-line bg-white/[0.03] hover:border-white/20"
                      }`}
                    >
                      <input type="checkbox" checked={selected(product)} onChange={() => toggle(product)} className="h-4 w-4 shrink-0 accent-qp-accent" />
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-qp-text">{product.name}</span>
                      <span className={`shrink-0 text-qp-hint font-semibold tabular-nums ${product.tip ? "text-qp-accent-text" : "text-qp-text-2"}`}>{productLabel(product, t)}</span>
                    </label>
                  ))}
                </div>
              ))}
            </div>
          )}
        </fieldset>

        {error && (
          <p role="alert" className="rounded-qp-control border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-300">
            {error}
          </p>
        )}
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  );
}

function LinkRow({ label, copyLabel, value, hint, children }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-qp-text">{label}</p>
        <div className="flex shrink-0 items-center gap-1">
          {children}
          <CopyButton value={value} label={copyLabel} />
        </div>
      </div>
      <pre className="min-w-0 overflow-x-auto whitespace-pre-wrap break-all rounded-qp-small border border-qp-line bg-black/40 px-3 py-2.5 font-mono text-qp-hint leading-relaxed text-qp-text-2">
        <code>{value}</code>
      </pre>
      {hint && <p className="text-qp-hint text-qp-text-3">{hint}</p>}
    </div>
  );
}

function GoalLinks({ goal, origin, onRegenerate, regenerating, onSaved }) {
  const t = useT();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const overlay = `${origin}/overlay/goal/${goal.overlayToken}`;
  const snippet = `<quickpay-goal goal-id="${goal.id}"></quickpay-goal>
<script src="${origin}/quickpay.v1.js"></script>`;

  // The language is saved with the goal, so the snippet and the link stay the same whatever it is.
  const saveLanguage = async (locale) => {
    setSaving(true);
    try {
      const response = await fetch(`/api/goals/${encodeURIComponent(goal.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale }),
      });
      const data = await response.json().catch(() => ({ error: true }));
      if (data.error) throw new Error(t.api(data.message, "Try again in a moment."));
      onSaved(data.goal);
      toast(t("Language saved"), goal.title, { type: "success" });
    } catch (error) {
      toast(t("Could not save the language"), error instanceof TypeError ? t("Check your connection and try again.") : error.message, { type: "error" });
    }
    setSaving(false);
  };

  return (
    <div className="qp-menu-in mt-4 flex min-w-0 flex-col gap-5 rounded-qp-control border border-qp-line bg-black/30 p-4">
      <div className="max-w-sm">
        <GoalLanguageField value={goal.locale} onChange={saveLanguage} disabled={saving} />
      </div>
      <LinkRow
        label={t("Website goal bar")}
        copyLabel={t("Copy website goal bar")}
        value={snippet}
        hint={t("Paste it where the bar should appear. It updates about once a minute and only shows the title and the sums.")}
      />
      <LinkRow
        label={t("OBS browser source")}
        copyLabel={t("Copy obs browser source")}
        value={overlay}
        hint={t("Secret link. Anyone with it can show this bar, so replace it if it leaks. Suggested size 1200 x 160.")}
      >
        <Button size="sm" variant="ghost" busy={regenerating} onClick={onRegenerate}>
          {t("Replace link")}
        </Button>
      </LinkRow>
      <OverlayPreview key={goal.locale ?? "page"} src={overlay} width={1200} height={160} title={t("Preview of the {title} goal bar", { title: goal.title })} />
    </div>
  );
}

function GoalCard({ goal, products, origin, onEdit, onDelete, onRegenerate, regenerating, onSaved }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const status = goalStatus(goal.progress);
  const names = [...products.buttons, ...products.guildProducts].filter(
    (product) => goal.buttonIds.includes(product.id) || goal.guildProductIds.includes(product.id)
  );
  const { raised, target, currency, percent, supporters, deadline, ended, period, resetsAt } = goal.progress;

  return (
    <li className={`min-w-0 rounded-qp-panel border bg-qp-surface p-5 transition-colors duration-200 sm:p-6 ${open ? "border-qp-accent/30" : "border-qp-line"}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-56">
          <p className="flex min-w-0 items-center gap-2">
            <span className="truncate text-lg font-semibold text-qp-text" title={goal.title}>
              {goal.title}
            </span>
            <Badge tone={status.tone} dot>
              {t(status.label)}
            </Badge>
          </p>
          <p className="mt-1 text-qp-hint text-qp-text-3">
            {period === "month" && resetsAt && !ended
              ? t("Every month, starts again {date}", { date: t.date(resetsAt, { ...DATE, timeZone: goal.timezone || "UTC" }) })
              : deadline
              ? ended
                ? t("Ended {date}", { date: t.date(deadline, DATE) })
                : t("Ends {date}", { date: t.date(deadline, DATE) })
              : t("No end date")}
            <span aria-hidden="true"> · </span>
            {t.n(supporters, "{count} payment", "{count} payments")}
            <span aria-hidden="true"> · </span>
            {t("since {date}", { date: t.date(goal.startsAt, DATE) })}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Button size="sm" variant={open ? "primary" : "secondary"} aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? t("Hide") : t("Embed and OBS")}
          </Button>
          <Button size="sm" onClick={() => onEdit(goal)} aria-label={t("Edit {name}", { name: goal.title })}>
            {t("Edit")}
          </Button>
          <Button size="sm" variant="dangerGhost" onClick={() => onDelete(goal)} aria-label={t("Delete {name}", { name: goal.title })}>
            {t("Delete")}
          </Button>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-end justify-between gap-2">
        <p className="text-2xl font-semibold tabular-nums text-qp-text">
          {t.money(raised, currency)}
          <span className="ml-2 text-sm font-semibold text-qp-text-3">{t("of {amount}", { amount: t.money(target, currency) })}</span>
        </p>
        <p className="font-mono text-sm font-semibold tabular-nums text-qp-accent-text">{Math.floor(percent)}%</p>
      </div>
      <div className="mt-2.5">
        <ProgressBar percent={percent} reached={goal.progress.reached} />
      </div>
      {names.length > 0 && (
        <p className="mt-3 flex flex-wrap gap-1.5">
          {names.map((product) => (
            <span key={product.id} className="max-w-full truncate rounded-md border border-qp-line bg-white/[0.04] px-2 py-0.5 text-xs font-semibold text-qp-text-2">
              {product.name}
            </span>
          ))}
        </p>
      )}

      {open && <GoalLinks goal={goal} origin={origin} onRegenerate={() => onRegenerate(goal)} regenerating={regenerating} onSaved={onSaved} />}
    </li>
  );
}

export default function GoalsPanel({ initialGoals, products, origin, plan }) {
  const t = useT();
  const { confirm } = usePopup();
  const { toast } = useToast();
  const [goals, setGoals] = useState(initialGoals);
  const [source, setSource] = useState(initialGoals);
  if (initialGoals !== source) {
    setSource(initialGoals);
    setGoals(initialGoals);
  }
  const [editing, setEditing] = useState(null);
  const [regenerating, setRegenerating] = useState(null);
  const hasProducts = products.buttons.length + products.guildProducts.length > 0;
  const goalSetup = useSetup("goal");
  const tipsSetup = useSetup("tips");

  const saved = (goal) => {
    setGoals((list) => (list.some((entry) => entry.id === goal.id) ? list.map((entry) => (entry.id === goal.id ? goal : entry)) : [goal, ...list]));
    setEditing(null);
  };

  const remove = (goal) =>
    confirm({
      title: t("Delete this goal?"),
      description: t("{goal} disappears from your website and its OBS link stops working. Sales are not touched. This cannot be undone.", { goal: <b>{goal.title}</b> }),
      confirmText: t("Delete goal"),
      cancelText: t("Keep it"),
      destructive: true,
      onConfirm: async () => {
        let data;
        try {
          const response = await fetch(`/api/goals/${encodeURIComponent(goal.id)}`, { method: "DELETE" });
          data = await response.json().catch(() => ({ error: true }));
        } catch {
          throw new Error(t("Could not reach quickpay. Check your connection and try again."));
        }
        if (data.error) throw new Error(t.api(data.message, "Could not delete the goal. Try again."));
        setGoals((list) => list.filter((entry) => entry.id !== goal.id));
        toast(t("Goal deleted"), goal.title);
      },
    });

  const regenerate = (goal) =>
    confirm({
      title: t("Replace the OBS link?"),
      description: t("The current link stops working within a minute. Paste the new one into your browser source afterwards."),
      confirmText: t("Replace link"),
      cancelText: t("Keep it"),
      onConfirm: async () => {
        setRegenerating(goal.id);
        try {
          const response = await fetch(`/api/goals/${encodeURIComponent(goal.id)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ regenerate: true }),
          });
          const data = await response.json().catch(() => ({ error: true }));
          if (data.error) throw new Error(t.api(data.message, "Could not replace the link. Try again."));
          setGoals((list) => list.map((entry) => (entry.id === goal.id ? data.goal : entry)));
          toast(t("Link replaced"), t("Copy the new link into OBS."), { type: "success" });
        } finally {
          setRegenerating(null);
        }
      },
    });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="max-w-xl text-sm text-qp-text-2">
          {t("Adds up paid sales of the products you link, minus refunds. Shown as a bar on your website or on stream.")}
        </p>
        {goals.length > 0 && (
          <Button onClick={goalSetup.start}>
            {t("New goal")}
          </Button>
        )}
      </div>

      {goals.length === 0 ? (
        <EmptyState
          title={t("No goals yet")}
          icon={
            <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M4 17V3.5M4 4h10l-2 3 2 3H4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          }
          action={
            hasProducts ? (
              <Button variant="primary" onClick={goalSetup.start}>
                {t("Create a goal")}
              </Button>
            ) : (
              <Button variant="primary" onClick={tipsSetup.start}>
                {t("Set up tips")}
              </Button>
            )
          }
        >
          {hasProducts
            ? t("Set a target, link the products that should count and share the bar with your community.")
            : t("Set up a tip product first. The setup can create a goal for it right away.")}
        </EmptyState>
      ) : (
        <ul className="grid min-w-0 grid-cols-1 gap-3">
          {goals.map((goal) => (
            <GoalCard
              key={goal.id}
              goal={goal}
              products={products}
              origin={origin}
              onEdit={setEditing}
              onDelete={remove}
              onRegenerate={regenerate}
              regenerating={regenerating === goal.id}
              onSaved={saved}
            />
          ))}
        </ul>
      )}

      {editing && <GoalModal key={editing.id} goal={editing} products={products} plan={plan} onClose={() => setEditing(null)} onSaved={saved} />}
    </div>
  );
}
