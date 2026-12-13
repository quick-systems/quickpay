"use client";

import { useId, useState } from "react";

import Modal from "@/components/ui/Modal";
import { Button, Field, Notice, Switch, inputClass } from "@/components/ui/controls";
import { segmentClass } from "@/components/ui/styles";
import { usePopup } from "@/components/PopupContext";
import { useToast } from "@/components/ToastContext";
import { CURRENCIES, MIN_CHARGE_MINOR, ZERO_DECIMAL, fromMinorUnits, toMinorUnits } from "@/lib/currencies";
import RolePicker, { ROLE_ID_PATTERN, roleHex } from "@/components/dash/guild/RolePicker";
import TipPricing, { PricingSwitch, tipFormErrors, tipFormFrom, tipPayload } from "@/components/dash/TipPricing";

const MAX = { name: 80, description: 300, message: 1500 };
const DAY_CHIPS = [7, 30, 90, 365];
const FIELD_ORDER = ["name", "price", "currency", "gets", "role", "days", "message", "limit"];
const DISCORD_FONT = { fontFamily: '"gg sans", "Noto Sans", system-ui, -apple-system, "Segoe UI", sans-serif' };
const SAMPLE_CODE = "XXXX-XXXX-XXXX";
const DAY_MS = 86400000;

const sectionLabel = "font-mono text-[10px] uppercase tracking-[0.25em] text-white/40";

const priceDecimals = (currency) => (ZERO_DECIMAL.has(currency) ? 0 : 2);
const lowestPrice = (currency) => fromMinorUnits(MIN_CHARGE_MINOR, currency).toFixed(priceDecimals(currency));

function oneLine(value, max) {
  const flat = String(value ?? "").replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 3).trimEnd()}...` : flat;
}

function toForm(product) {
  const p = product ?? {};
  const limit = p.perUserLimit ?? null;
  const price = Number(p.price);
  return {
    name: p.name ?? "",
    description: p.description ?? "",
    price:
      p.price !== undefined && p.price !== null && Number.isFinite(price)
        ? price.toFixed(priceDecimals(p.currency ?? "PLN"))
        : "",
    currency: p.currency ?? "PLN",
    pricing: p.tip ? "tip" : "fixed",
    tip: tipFormFrom(p.tip ?? null, p.currency ?? "PLN"),
    giveRole: Boolean(p.grantRoleId),
    roleId: p.grantRoleId ?? "",
    timed: Boolean(p.roleDurationDays),
    days: p.roleDurationDays ? String(p.roleDurationDays) : "30",
    giveMessage: Boolean(p.deliveryMessage),
    message: p.deliveryMessage ?? "",
    giveCode: Boolean(p.useCodes),
    active: p.active ?? true,
    limitMode: limit === null ? "unlimited" : limit === 1 ? "once" : "custom",
    limit: limit && limit !== 1 ? String(limit) : "5",
  };
}

function parsePrice(raw) {
  const text = String(raw ?? "").replace(/\s/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return NaN;
  return Number(text);
}

function parseWhole(raw) {
  const text = String(raw ?? "").trim();
  return /^\d+$/.test(text) ? Number(text) : NaN;
}

const inRange = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

function toPayload(form) {
  const days = parseWhole(form.days);
  return {
    name: form.name.trim(),
    description: form.description.trim() || null,
    price: form.pricing === "tip" ? null : parsePrice(form.price),
    currency: form.currency,
    tip: form.pricing === "tip" ? tipPayload(form.tip) : null,
    active: form.active,
    grantRoleId: form.giveRole ? form.roleId.trim() || null : null,
    roleDurationDays: form.giveRole && form.timed ? days : null,
    deliveryMessage: form.giveMessage ? form.message.trim() || null : null,
    useCodes: form.giveCode,
    perUserLimit: form.limitMode === "unlimited" ? null : form.limitMode === "once" ? 1 : parseWhole(form.limit),
  };
}

function validate(form, { roles, rolesSynced, keepRoleId }) {
  const errors = {};
  if (!form.name.trim()) errors.name = "Give the product a name.";

  const price = parsePrice(form.price);
  if (form.pricing === "tip") {
    const tip = tipFormErrors(form.tip, form.currency);
    if (Object.keys(tip).length) errors.price = Object.values(tip)[0];
  } else if (!String(form.price).trim()) errors.price = "Enter a price.";
  else if (!Number.isFinite(price)) errors.price = "Use a number like 9.99 or 9,99.";
  else if (toMinorUnits(price, form.currency) < MIN_CHARGE_MINOR) {
    errors.price = `The lowest price is ${lowestPrice(form.currency)} ${form.currency}.`;
  } else if (priceDecimals(form.currency) === 0 && !Number.isInteger(price)) {
    errors.price = `Use a whole number for ${form.currency}.`;
  } else if (price > 100000) errors.price = "The highest price is 100000.";

  if (!CURRENCIES.some((c) => c.code === form.currency)) errors.currency = "Pick a currency.";

  if (form.pricing !== "tip" && !form.giveRole && !form.giveMessage && !form.giveCode) {
    errors.gets = "Pick at least one thing the buyer gets.";
  }

  if (form.giveRole) {
    const roleId = form.roleId.trim();
    if (!roleId) errors.role = rolesSynced ? "Pick a role." : "Enter the role ID.";
    else if (!ROLE_ID_PATTERN.test(roleId)) errors.role = "A role ID is a number with 5 to 25 digits.";
    else if (rolesSynced && roleId !== keepRoleId) {
      const role = roles.find((candidate) => candidate.id === roleId);
      if (!role) errors.role = "Pick a role from the list.";
      else if (role.problem) errors.role = role.problem;
    }
    if (form.timed && !inRange(parseWhole(form.days), 1, 3650)) {
      errors.days = "Use a whole number of days from 1 to 3650.";
    }
  }

  if (form.giveMessage && !form.message.trim()) errors.message = "Write the message, or turn Message off.";

  if (form.limitMode === "custom" && !inRange(parseWhole(form.limit), 1, 1000)) {
    errors.limit = "Use a whole number from 1 to 1000.";
  }

  return errors;
}

function fieldForServerMessage(message) {
  const text = String(message ?? "");
  if (/give the product a name/i.test(text)) return "name";
  if (/^price|minimum|maximum|suggested amount/i.test(text)) return "price";
  if (/currency/i.test(text)) return "currency";
  if (/role duration/i.test(text)) return "days";
  if (/limit per buyer/i.test(text)) return "limit";
  if (/choose what the buyer gets/i.test(text)) return "gets";
  if (/role/i.test(text)) return "role";
  return null;
}

function changedFields(before, after) {
  const changes = {};
  for (const key of Object.keys(after)) {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) changes[key] = after[key];
  }
  return changes;
}

const dayLabel = (days) => `${days} day${days === 1 ? "" : "s"}`;

function Counter({ value, max }) {
  const near = value > max * 0.9;
  return (
    <span className={`shrink-0 tabular-nums ${near ? "text-amber-300" : "text-white/30"}`} aria-live="polite">
      {value}/{max}
    </span>
  );
}

function HintWithCounter({ children, value, max }) {
  return (
    <span className="flex items-start justify-between gap-3">
      <span>{children}</span>
      <Counter value={value} max={max} />
    </span>
  );
}

function Segmented({ label, options, value, onChange, disabled }) {
  const onKeyDown = (event, index) => {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (index + step + options.length) % options.length;
    onChange(options[next][0]);
    event.currentTarget.parentElement?.children[next]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="grid auto-cols-fr grid-flow-col gap-1 rounded-xl border border-white/10 bg-white/5 p-1"
    >
      {options.map(([key, text], index) => {
        const selected = value === key;
        return (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange(key)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={segmentClass(selected)}
          >
            {text}
          </button>
        );
      })}
    </div>
  );
}

const ICONS = {
  role: (
    <>
      <circle cx="10" cy="7" r="3" />
      <path d="M4 17c.8-3 3.2-4.5 6-4.5s5.2 1.5 6 4.5" strokeLinecap="round" />
    </>
  ),
  message: (
    <>
      <path d="M3.5 5.5A1.5 1.5 0 0 1 5 4h10a1.5 1.5 0 0 1 1.5 1.5v7A1.5 1.5 0 0 1 15 14H8l-3.5 2.5V14H5a1.5 1.5 0 0 1-1.5-1.5v-7z" strokeLinejoin="round" />
    </>
  ),
  code: (
    <>
      <circle cx="7" cy="10" r="3" />
      <path d="M10 10h7M14.5 10v2.5M17 10v2" strokeLinecap="round" />
    </>
  ),
};

function DeliverableCard({ id, kind, on, onToggle, title, text, invalid, children }) {
  return (
    <div
      className={`rounded-2xl border transition-colors duration-200 ${
        on ? "border-[#b66dff]/40 bg-[#b66dff]/[0.04]" : invalid ? "border-red-500/40" : "border-white/10 hover:border-white/20"
      }`}
    >
      <button
        id={id}
        type="button"
        role="checkbox"
        aria-checked={on}
        onClick={onToggle}
        className="flex w-full cursor-pointer items-start gap-3 rounded-2xl p-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-[#b66dff]/60"
      >
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors duration-200 ${
            on ? "bg-[#611aa8] text-white" : "bg-white/5 text-white/50"
          }`}
        >
          <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            {ICONS[kind]}
          </svg>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-white">{title}</span>
          <span className="mt-0.5 block text-xs font-medium text-white/45">{text}</span>
        </span>
        <span
          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors duration-200 ${
            on ? "border-[#b66dff] bg-[#b66dff] text-[#0d0d0f]" : "border-white/20"
          }`}
          aria-hidden="true"
        >
          {on && (
            <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="3">
              <path d="M4.5 10.5l3.5 3.5 7.5-8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </span>
      </button>
      {on && (
        <div className="flex flex-col gap-4 border-t border-white/5 px-4 pb-4 pt-4 motion-safe:animate-[riseIn_0.25s_ease-out]">
          {children}
        </div>
      )}
    </div>
  );
}

function renderInline(text, keyPrefix) {
  const pattern = /(\*\*[^*\n]+\*\*|__[^_\n]+__|~~[^~\n]+~~|`[^`\n]+`|\*[^*\s][^*\n]*\*|https?:\/\/[^\s<]+)/g;
  const nodes = [];
  let last = 0;
  let match;
  let index = 0;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    const token = match[0];
    const key = `${keyPrefix}-${index++}`;
    if (token.startsWith("**")) nodes.push(<strong key={key} className="font-bold text-[#f2f3f5]">{token.slice(2, -2)}</strong>);
    else if (token.startsWith("__")) nodes.push(<span key={key} className="underline">{token.slice(2, -2)}</span>);
    else if (token.startsWith("~~")) nodes.push(<s key={key}>{token.slice(2, -2)}</s>);
    else if (token.startsWith("`")) {
      nodes.push(
        <code key={key} className="rounded bg-[#1e1f22] px-1 py-px font-mono text-[0.85em] text-[#dbdee1]">
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("*")) nodes.push(<em key={key}>{token.slice(1, -1)}</em>);
    else nodes.push(<span key={key} className="text-[#00a8fc]">{token}</span>);
    last = match.index + token.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

function DiscordMarkdown({ source }) {
  const lines = String(source ?? "").split("\n");
  const blocks = [];
  let code = null;

  lines.forEach((line, index) => {
    const key = `l${index}`;
    if (line.trim().startsWith("```")) {
      if (code) {
        blocks.push(
          <pre key={key} className="my-1 whitespace-pre-wrap break-words rounded-md border border-[#1e1f22] bg-[#1e1f22] p-2 font-mono text-[12px] text-[#dbdee1]">
            {code.join("\n")}
          </pre>
        );
        code = null;
      } else {
        code = [];
      }
      return;
    }
    if (code) {
      code.push(line);
      return;
    }
    if (line.startsWith("### ")) blocks.push(<p key={key} className="mt-1 text-[15px] font-bold text-[#f2f3f5]">{renderInline(line.slice(4), key)}</p>);
    else if (line.startsWith("## ")) blocks.push(<p key={key} className="mt-1 text-[17px] font-bold text-[#f2f3f5]">{renderInline(line.slice(3), key)}</p>);
    else if (line.startsWith("# ")) blocks.push(<p key={key} className="mt-1 text-[20px] font-bold text-[#f2f3f5]">{renderInline(line.slice(2), key)}</p>);
    else if (line.startsWith("-# ")) blocks.push(<p key={key} className="text-[11px] text-[#949ba4]">{renderInline(line.slice(3), key)}</p>);
    else if (line.startsWith("> ")) {
      blocks.push(
        <p key={key} className="border-l-4 border-[#4e5058] pl-2">
          {renderInline(line.slice(2), key)}
        </p>
      );
    } else if (/^[-*] /.test(line)) {
      blocks.push(
        <p key={key} className="flex gap-2 pl-1">
          <span aria-hidden="true">•</span>
          <span className="min-w-0">{renderInline(line.slice(2), key)}</span>
        </p>
      );
    } else if (!line.trim()) blocks.push(<p key={key} className="h-[1.2em]" aria-hidden="true" />);
    else blocks.push(<p key={key}>{renderInline(line, key)}</p>);
  });

  if (code) {
    blocks.push(
      <pre key="tail" className="my-1 whitespace-pre-wrap break-words rounded-md bg-[#1e1f22] p-2 font-mono text-[12px] text-[#dbdee1]">
        {code.join("\n")}
      </pre>
    );
  }

  return <div className="break-words">{blocks}</div>;
}

function BotHeader() {
  return (
    <div className="flex items-center gap-2">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#611aa8] text-[11px] font-black text-white" aria-hidden="true">
        Q
      </span>
      <span className="text-[13px] font-semibold text-[#f2f3f5]">quickpay</span>
      <span className="rounded bg-[#5865f2] px-1 py-px text-[9px] font-bold leading-tight text-white">APP</span>
    </div>
  );
}

function DiscordPanel({ accent, children }) {
  return (
    <div
      className="flex flex-col gap-1.5 rounded-lg border-l-4 bg-[#2b2d31] px-3 py-2.5 text-[13px] leading-snug text-[#dbdee1]"
      style={{ borderLeftColor: accent }}
    >
      {children}
    </div>
  );
}

const Divider = () => <hr className="my-1 border-[#3f4147]" />;

function BuyPreview({ name, priceText, currency, stock, timedDays, active, description, tipFrom = null }) {
  const soldOut = stock === 0;
  const parts = [tipFrom ? `Pay what you want, from ${tipFrom} ${currency}` : `${priceText} ${currency}`];
  if (typeof stock === "number") parts.push(`${stock} left`);
  if (timedDays) parts.push(`${dayLabel(timedDays)} access`);
  const optionText = parts.join(" · ").slice(0, 100);
  const label = name.slice(0, 100);
  const subtext = oneLine(description, 300);

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[11px] font-bold text-white/50">/buy</p>
      <div className="rounded-xl bg-[#313338] p-3" style={DISCORD_FONT}>
        <BotHeader />
        <div className="mt-2 pl-9">
          <DiscordPanel accent="#b66dff">
            <p className="text-[17px] font-bold text-[#f2f3f5]">Shop</p>
            <Divider />
            {soldOut ? (
              <p>
                <s>{name}</s> · sold out
              </p>
            ) : (
              <p>
                <strong className="font-bold text-[#f2f3f5]">{name}</strong> ·{" "}
                <code className="rounded bg-[#1e1f22] px-1 py-px font-mono text-[0.85em]">{optionText}</code>
                {subtext && <span className="mt-0.5 block text-[11px] text-[#949ba4]">{subtext}</span>}
              </p>
            )}
            <Divider />
            <div className="overflow-hidden rounded-md border border-[#1e1f22] bg-[#1e1f22]">
              <div className="flex items-center justify-between px-2.5 py-2 text-[#949ba4]">
                <span>Select a product</span>
                <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M5 8l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              {soldOut ? (
                <p className="border-t border-[#2b2d31] bg-[#2b2d31]/60 px-2.5 py-2 text-[11px] text-[#949ba4]">
                  Not in the menu while sold out.
                </p>
              ) : (
                <div className="border-t border-[#2b2d31] bg-[#2b2d31] px-2.5 py-2">
                  <p className="truncate text-[13px] text-[#f2f3f5]">{label}</p>
                  <p className="truncate text-[11px] text-[#b5bac1]">{optionText}</p>
                </div>
              )}
            </div>
          </DiscordPanel>
        </div>
      </div>
      {!active && <p className="text-[11px] font-medium text-amber-300">Paused, so /buy does not list it until you turn sales back on.</p>}
    </div>
  );
}

function DmPreview({ name, guildName, giveRole, expiry, giveCode, message }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[11px] font-bold text-white/50">DM after payment</p>
      <div className="rounded-xl bg-[#313338] p-3" style={DISCORD_FONT}>
        <BotHeader />
        <div className="mt-2 pl-9">
          <DiscordPanel accent="#2dd4a7">
            <p className="text-[17px] font-bold text-[#f2f3f5]">Purchase complete</p>
            <Divider />
            <p>
              Thanks for your support. <strong className="font-bold text-[#f2f3f5]">{name}</strong> is now yours.
            </p>
            {giveRole && (
              <p className="text-[11px] text-[#949ba4]">
                Your role has been added in <strong className="font-bold">{guildName}</strong>.
              </p>
            )}
            {giveRole && expiry && <p className="text-[11px] text-[#949ba4]">It lasts until {expiry}.</p>}
            {giveCode && (
              <>
                <Divider />
                <p className="text-[15px] font-bold text-[#f2f3f5]">Your code</p>
                <pre className="rounded-md border border-[#1e1f22] bg-[#1e1f22] p-2 font-mono text-[12px] text-[#dbdee1]">{SAMPLE_CODE}</pre>
              </>
            )}
            {message && (
              <>
                <Divider />
                <p className="text-[15px] font-bold text-[#f2f3f5]">From the seller</p>
                <DiscordMarkdown source={message} />
              </>
            )}
            {(giveCode || message) && (
              <p className="text-[11px] text-[#949ba4]">Lost this message? Run /purchases in the server to see it again.</p>
            )}
          </DiscordPanel>
        </div>
      </div>
      {giveCode && <p className="text-xs font-medium text-white/40">The code shown is an example. Each buyer gets a real one from your pool.</p>}
    </div>
  );
}

function RolePill({ role, roleId }) {
  const hex = roleHex(role?.color);
  return (
    <span
      className="inline-flex max-w-full items-center truncate rounded px-1.5 py-0.5 text-xs font-semibold"
      style={{ color: hex, backgroundColor: `${hex}26` }}
    >
      @{role?.name ?? `role ${roleId}`}
    </span>
  );
}

function EditorDialog({ open, guildId, guildName, product, roles, rolesSynced, onClose, onManageCodes, onSaved }) {
  const { confirm } = usePopup();
  const { toast } = useToast();
  const uid = useId();
  const ids = {
    form: `${uid}-form`,
    name: `${uid}-name`,
    description: `${uid}-description`,
    price: `${uid}-price`,
    currency: `${uid}-currency`,
    gets: `${uid}-gets`,
    role: `${uid}-role`,
    days: `${uid}-days`,
    message: `${uid}-message`,
    limit: `${uid}-limit`,
    preview: `${uid}-preview`,
  };

  const isEdit = Boolean(product.id);
  const isDuplicate = !isEdit && Boolean(product.name);
  const [initial] = useState(() => toForm(product));
  const [form, setForm] = useState(initial);
  const [showErrors, setShowErrors] = useState(false);
  const [serverError, setServerError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [openedAt] = useState(() => Date.now());

  const keepRoleId = isEdit ? product.grantRoleId ?? null : null;
  const errors = showErrors ? validate(form, { roles, rolesSynced, keepRoleId }) : {};
  const errorFor = (key) => errors[key] ?? (serverError?.field === key ? serverError.message : null);
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);

  const update = (patch) => {
    setForm((current) => ({ ...current, ...patch }));
    setServerError((current) => (current?.field ? null : current));
  };

  const focusField = (key) => {
    requestAnimationFrame(() => {
      const node = document.getElementById(ids[key]);
      if (!node) return;
      node.scrollIntoView({ block: "center", behavior: "smooth" });
      node.focus({ preventScroll: true });
    });
  };

  const discardThen = (action) => {
    if (!dirty) return action();
    confirm({
      title: "Discard changes?",
      description: isEdit ? "Your edits to this product are not saved." : "This product has not been saved yet.",
      confirmText: "Discard",
      cancelText: "Keep editing",
      destructive: true,
      onConfirm: () => action(),
    });
  };

  const requestClose = () => {
    if (saving) return;
    discardThen(() => onClose?.());
  };

  const submit = async (event) => {
    event?.preventDefault();
    if (saving) return;

    const found = validate(form, { roles, rolesSynced, keepRoleId });
    setShowErrors(true);
    const firstInvalid = FIELD_ORDER.find((key) => found[key]);
    if (firstInvalid) {
      focusField(firstInvalid);
      return;
    }

    const body = toPayload(form);
    let request;
    if (isEdit) {
      const changes = changedFields(toPayload(initial), body);
      if (Object.keys(changes).length === 0) {
        onClose?.();
        return;
      }
      request = { url: `/api/products/${product.id}`, method: "PATCH", body: changes };
    } else {
      request = { url: `/api/guilds/${guildId}/products`, method: "POST", body };
    }

    setSaving(true);
    setServerError(null);
    try {
      const response = await fetch(request.url, {
        method: request.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request.body),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data || data.error || !data.product) {
        const message = data?.message || "Could not save the product. Try again.";
        const field = fieldForServerMessage(message);
        setServerError({ field, message });
        setSaving(false);
        if (field) focusField(field);
        return;
      }

      const created = !isEdit;
      const saved = data.product;
      if (created) {
        toast(
          "Product created",
          saved.useCodes
            ? "Add codes next so buyers can get one."
            : saved.active
              ? `${saved.name} is on sale in /buy.`
              : `${saved.name} is saved as paused.`,
          { type: "success" }
        );
      } else {
        toast("Changes saved", saved.name, { type: "success" });
      }
      setSaving(false);
      onSaved?.(saved, created);
    } catch {
      setServerError({ field: null, message: "Could not reach quickpay. Check your connection and try again." });
      setSaving(false);
    }
  };

  const onFormKeyDown = (event) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      submit();
    }
  };

  const selectedRole =
    roles.find((role) => role.id === form.roleId.trim()) ??
    (product.role && product.role.id === form.roleId.trim() ? product.role : null);
  const selectedProblem = rolesSynced && form.giveRole && selectedRole?.problem && form.roleId.trim() === keepRoleId ? selectedRole.problem : null;

  const priceValue = parsePrice(form.price);
  const priceText = (Number.isFinite(priceValue) ? priceValue : 0).toFixed(priceDecimals(form.currency));
  const days = parseWhole(form.days);
  const timedDays = form.giveRole && form.timed && inRange(days, 1, 3650) ? days : null;
  const expiry = timedDays
    ? new Date(openedAt + timedDays * DAY_MS).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })
    : null;

  const hadCodes = isEdit && Boolean(product.useCodes);
  const stockInfo = hadCodes && product.stock ? product.stock : null;
  const stock = form.giveCode ? (stockInfo ? stockInfo.available : 0) : null;
  const previewName = form.name.trim() || "Product name";
  const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || "");

  const title = isEdit ? "Edit product" : isDuplicate ? "Duplicate product" : "New product";
  const description = isEdit
    ? "Changes apply to the next purchase. Orders already paid keep what they got."
    : "Members buy it with /buy in your server.";

  const previewBody = (
    <div className="flex flex-col gap-5">
      {(form.giveRole || form.giveCode || form.giveMessage) && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-white/45">
          <span>Buyer gets</span>
          {form.giveRole && form.roleId.trim() && <RolePill role={selectedRole} roleId={form.roleId.trim()} />}
          {form.giveRole && form.roleId.trim() && <span>{timedDays ? `for ${dayLabel(timedDays)}` : "for good"}</span>}
          {form.giveRole && !form.roleId.trim() && <span className="rounded bg-white/5 px-1.5 py-0.5 font-bold text-white/60">a role</span>}
          {form.giveCode && <span className="rounded bg-white/5 px-1.5 py-0.5 font-bold text-white/60">a code</span>}
          {form.giveMessage && <span className="rounded bg-white/5 px-1.5 py-0.5 font-bold text-white/60">a DM</span>}
        </div>
      )}
      <BuyPreview
        name={previewName}
        tipFrom={form.pricing === "tip" && Number.isFinite(parsePrice(form.tip.min)) ? parsePrice(form.tip.min).toFixed(priceDecimals(form.currency)) : null}
        priceText={priceText}
        currency={form.currency}
        stock={stock}
        timedDays={timedDays}
        active={form.active}
        description={form.description}
      />
      <DmPreview
        name={previewName}
        guildName={guildName || "your server"}
        giveRole={form.giveRole}
        expiry={expiry}
        giveCode={form.giveCode}
        message={form.giveMessage ? form.message.trim() : ""}
      />
    </div>
  );

  return (
    <Modal
      open={open}
      onClose={requestClose}
      title={title}
      description={description}
      size="xl"
      busy={saving}
      footer={
        <>
          <span className="hidden text-xs font-medium text-white/40 sm:mr-auto sm:inline">
            {isMac ? "Cmd" : "Ctrl"} + Enter to save
          </span>
          <Button onClick={requestClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form={ids.form} busy={saving}>
            {isEdit ? "Save changes" : "Create product"}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <form id={ids.form} noValidate onSubmit={submit} onKeyDown={onFormKeyDown} className="flex min-w-0 flex-col gap-8">
          {serverError && !serverError.field && (
            <div role="alert">
              <Notice tone="danger" title="Could not save the product">
                {serverError.message}
              </Notice>
            </div>
          )}

          <section className="flex flex-col gap-4" aria-labelledby={`${uid}-basics`}>
            <h3 id={`${uid}-basics`} className={sectionLabel}>
              Basics
            </h3>
            <Field
              id={ids.name}
              label="Name"
              error={errorFor("name")}
              hint={<HintWithCounter value={form.name.length} max={MAX.name}>Shown in /buy and on the receipt.</HintWithCounter>}
            >
              {({ id, invalid }) => (
                <input
                  id={id}
                  data-autofocus
                  type="text"
                  maxLength={MAX.name}
                  autoComplete="off"
                  placeholder="VIP membership"
                  value={form.name}
                  aria-invalid={invalid || undefined}
                  onChange={(event) => update({ name: event.target.value })}
                  className={inputClass}
                />
              )}
            </Field>

            <Field
              id={ids.description}
              label="Description"
              optional
              hint={
                <HintWithCounter value={form.description.length} max={MAX.description}>
                  A short line buyers see in /buy.
                </HintWithCounter>
              }
            >
              {({ id }) => (
                <textarea
                  id={id}
                  rows={2}
                  maxLength={MAX.description}
                  placeholder="Access to members-only channels and monthly giveaways."
                  value={form.description}
                  onChange={(event) => update({ description: event.target.value })}
                  className={`${inputClass} resize-y`}
                />
              )}
            </Field>

            <PricingSwitch value={form.pricing} onChange={(pricing) => update({ pricing })} />
            <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-3 sm:grid-cols-[minmax(0,1fr)_8rem]">
              {form.pricing === "tip" ? (
                <p id={ids.price} tabIndex={-1} className="self-end pb-2.5 text-xs font-medium text-white/45 outline-none">
                  Members pick the amount in a short form after choosing it in /buy, with an optional name and public message.
                </p>
              ) : (
              <Field id={ids.price} label="Price" error={errorFor("price")} hint={`From ${lowestPrice(form.currency)} up to 100000.`}>
                {({ id, invalid }) => (
                  <input
                    id={id}
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="9.99"
                    value={form.price}
                    aria-invalid={invalid || undefined}
                    onChange={(event) => update({ price: event.target.value })}
                    onBlur={() => {
                      const value = parsePrice(form.price);
                      const decimals = priceDecimals(form.currency);
                      if (Number.isFinite(value) && (decimals > 0 || Number.isInteger(value))) {
                        update({ price: value.toFixed(decimals) });
                      }
                    }}
                    className={`${inputClass} tabular-nums`}
                  />
                )}
              </Field>
              )}
              <Field id={ids.currency} label="Currency" error={errorFor("currency")}>
                {({ id, invalid }) => (
                  <select
                    id={id}
                    value={form.currency}
                    aria-invalid={invalid || undefined}
                    onChange={(event) =>
                      update({
                        currency: event.target.value,
                        ...(ZERO_DECIMAL.has(event.target.value) !== ZERO_DECIMAL.has(form.currency) ? { tip: tipFormFrom(null, event.target.value) } : {}),
                      })
                    }
                    className={`${inputClass} cursor-pointer [&>option]:bg-[#0d0d0f]`}
                  >
                    {CURRENCIES.map((currency) => (
                      <option key={currency.code} value={currency.code}>
                        {currency.code}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            </div>
            {form.pricing === "tip" && (
              <TipPricing
                idPrefix={uid}
                form={form.tip}
                currency={form.currency}
                errors={showErrors ? tipFormErrors(form.tip, form.currency) : {}}
                onChange={(tip) => update({ tip })}
              />
            )}
          </section>

          <section className="flex flex-col gap-3" aria-labelledby={`${uid}-gets-label`}>
            <div>
              <h3 id={`${uid}-gets-label`} className={sectionLabel}>
                What the buyer gets
              </h3>
              <p className="mt-1.5 text-xs font-medium text-white/40">
                {form.pricing === "tip"
                  ? "Optional for pay what you want. A thank-you role or message is delivered right after payment."
                  : "Pick one or more. Everything is delivered right after payment."}
              </p>
            </div>

            {errorFor("gets") && (
              <p className="text-xs font-medium text-red-400" role="alert">
                {errorFor("gets")}
              </p>
            )}

            <DeliverableCard
              id={ids.gets}
              kind="role"
              on={form.giveRole}
              invalid={Boolean(errorFor("gets"))}
              onToggle={() => update({ giveRole: !form.giveRole })}
              title="Role"
              text="The bot gives the buyer a role in this server."
            >
              <div className="flex flex-col gap-1.5">
                {rolesSynced && (
                  <label htmlFor={ids.role} className="text-sm font-bold text-white">
                    Role
                  </label>
                )}
                <RolePicker
                  id={ids.role}
                  roles={roles}
                  rolesSynced={rolesSynced}
                  value={form.roleId}
                  invalid={Boolean(errorFor("role"))}
                  disabled={saving}
                  onChange={(roleId) => update({ roleId })}
                />
                {errorFor("role") && (
                  <p className="text-xs font-medium text-red-400" role="alert">
                    {errorFor("role")}
                  </p>
                )}
                {!errorFor("role") && selectedProblem && (
                  <p className="text-xs font-medium text-amber-300">The bot cannot hand out this role right now. {selectedProblem}</p>
                )}
              </div>

              <div className="flex flex-col gap-2">
                <p className="text-sm font-bold text-white">
                  How long
                </p>
                <Segmented
                  label="How long the role lasts"
                  options={[
                    ["permanent", "Permanent"],
                    ["timed", "Time limited"],
                  ]}
                  value={form.timed ? "timed" : "permanent"}
                  onChange={(key) => update({ timed: key === "timed" })}
                />
              </div>

              {form.timed && (
                <div className="flex flex-col gap-2">
                  <Field id={ids.days} label="Days" error={errorFor("days")}>
                    {({ id, invalid }) => (
                      <input
                        id={id}
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={3650}
                        step={1}
                        value={form.days}
                        aria-invalid={invalid || undefined}
                        onChange={(event) => update({ days: event.target.value })}
                        className={`${inputClass} tabular-nums sm:max-w-40`}
                      />
                    )}
                  </Field>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick durations">
                    {DAY_CHIPS.map((chip) => {
                      const selected = parseWhole(form.days) === chip;
                      return (
                        <button
                          key={chip}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => update({ days: String(chip) })}
                          className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-bold outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-[#b66dff]/60 ${
                            selected
                              ? "border-[#b66dff]/40 bg-[#b66dff]/10 text-[#b66dff]"
                              : "border-white/10 text-white/50 hover:border-white/20 hover:text-white"
                          }`}
                        >
                          {dayLabel(chip)}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-xs font-medium text-white/40">
                    When the time runs out, the bot removes the role. Buying again extends it.
                  </p>
                </div>
              )}
            </DeliverableCard>

            <DeliverableCard
              kind="message"
              on={form.giveMessage}
              invalid={Boolean(errorFor("gets"))}
              onToggle={() => update({ giveMessage: !form.giveMessage })}
              title="Message"
              text="A private message the bot sends to the buyer."
            >
              <Field
                id={ids.message}
                label="Message"
                error={errorFor("message")}
                hint={
                  <HintWithCounter value={form.message.length} max={MAX.message}>
                    Sent by DM after payment. Discord markdown works. Use it for links, instructions or access details.
                  </HintWithCounter>
                }
              >
                {({ id, invalid }) => (
                  <textarea
                    id={id}
                    rows={5}
                    maxLength={MAX.message}
                    placeholder={"Welcome in! Grab the download here: https://example.com/download\nQuestions? Open a ticket in #support."}
                    value={form.message}
                    aria-invalid={invalid || undefined}
                    onChange={(event) => update({ message: event.target.value })}
                    className={`${inputClass} resize-y`}
                  />
                )}
              </Field>
            </DeliverableCard>

            <DeliverableCard
              kind="code"
              on={form.giveCode}
              invalid={Boolean(errorFor("gets"))}
              onToggle={() => update({ giveCode: !form.giveCode })}
              title="Unique code"
              text="A license key, gift card or any one-time code."
            >
              <p className="text-sm font-medium text-white/55">
                Each buyer gets one code from this product&apos;s pool. The same code is never sent twice.
              </p>

              {hadCodes && stockInfo ? (
                <div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 sm:flex-row sm:items-center sm:justify-between">
                  <dl className="grid grid-cols-3 gap-4 text-center sm:text-left">
                    {[
                      ["Available", stockInfo.available, stockInfo.available === 0 ? "text-red-400" : "text-white"],
                      ["Reserved", stockInfo.reserved, "text-white"],
                      ["Sold", stockInfo.sold, "text-white"],
                    ].map(([label, value, tone]) => (
                      <div key={label}>
                        <dt className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/40">{label}</dt>
                        <dd className={`text-lg font-black tabular-nums ${tone}`}>{value}</dd>
                      </div>
                    ))}
                  </dl>
                  <Button size="sm" onClick={() => discardThen(() => onManageCodes?.(product))} disabled={saving}>
                    Manage codes
                  </Button>
                </div>
              ) : null}

              {hadCodes && stockInfo && stockInfo.available === 0 && (
                <Notice tone="warning" title="No codes left">
                  The product shows as sold out in /buy until you add more.
                </Notice>
              )}

              {!isEdit && (
                <Notice tone="accent" title="You add codes right after saving">
                  The code manager opens as soon as the product is created. Until it has codes, the product shows as sold out.
                </Notice>
              )}

              {isEdit && !hadCodes && (
                <Notice tone="warning" title="Sold out until codes are added">
                  If this product has no codes yet, it shows as sold out in /buy. Save, then use Manage codes on the product.
                </Notice>
              )}
            </DeliverableCard>
          </section>

          <section className="flex flex-col gap-4" aria-labelledby={`${uid}-availability`}>
            <h3 id={`${uid}-availability`} className={sectionLabel}>
              Availability
            </h3>

            <div className="flex items-center justify-between gap-4 rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <div className="min-w-0">
                <p className="text-sm font-bold text-white">On sale</p>
                <p className="mt-0.5 text-xs font-medium text-white/40">
                  {form.active ? "Listed in /buy." : "Paused. It stays here but /buy does not list it."}
                </p>
              </div>
              <Switch on={form.active} onChange={(active) => update({ active })} label="On sale" />
            </div>

            <div className="flex flex-col gap-2">
              <p className="text-sm font-bold text-white">Limit per buyer</p>
              <Segmented
                label="Limit per buyer"
                options={[
                  ["unlimited", "Unlimited"],
                  ["once", "Once"],
                  ["custom", "Custom"],
                ]}
                value={form.limitMode}
                onChange={(limitMode) => update({ limitMode })}
              />
              {form.limitMode === "custom" ? (
                <Field id={ids.limit} label="Purchases per buyer" error={errorFor("limit")} hint="From 1 to 1000.">
                  {({ id, invalid }) => (
                    <input
                      id={id}
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={1000}
                      step={1}
                      value={form.limit}
                      aria-invalid={invalid || undefined}
                      onChange={(event) => update({ limit: event.target.value })}
                      className={`${inputClass} tabular-nums sm:max-w-40`}
                    />
                  )}
                </Field>
              ) : (
                <p className="text-xs font-medium text-white/40">
                  {form.limitMode === "once"
                    ? "Each Discord account can buy this one time."
                    : "Buyers can purchase this as many times as they like."}
                </p>
              )}
            </div>
          </section>
        </form>

        <aside className="min-w-0 lg:sticky lg:top-0 lg:self-start" aria-label="Preview in Discord">
          <button
            type="button"
            aria-expanded={previewOpen}
            aria-controls={ids.preview}
            onClick={() => setPreviewOpen((value) => !value)}
            className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-left outline-none transition-colors duration-200 hover:border-white/20 focus-visible:ring-2 focus-visible:ring-[#b66dff]/60 lg:hidden"
          >
            <span className="text-sm font-bold text-white">Preview in Discord</span>
            <svg
              viewBox="0 0 20 20"
              className={`h-4 w-4 text-white/40 motion-safe:transition-transform motion-safe:duration-200 ${previewOpen ? "rotate-180" : ""}`}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="M5 8l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <p className={`${sectionLabel} mb-4 hidden lg:block`}>Preview in Discord</p>
          <div id={ids.preview} className={`${previewOpen ? "mt-4 block" : "hidden"} lg:mt-0 lg:block`}>
            {previewBody}
          </div>
        </aside>
      </div>
    </Modal>
  );
}

export default function ProductEditor(props) {
  const { product, open } = props;
  const [session, setSession] = useState({ raw: product, shown: product, version: 0 });

  if (product !== session.raw) {
    setSession({
      raw: product,
      shown: product ?? session.shown,
      version: product ? session.version + 1 : session.version,
    });
  }

  const current = product ?? session.shown;
  if (!current) return null;

  return (
    <EditorDialog
      key={session.version}
      {...props}
      roles={Array.isArray(props.roles) ? props.roles : []}
      product={current}
      open={Boolean(open && product)}
    />
  );
}
