"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CURRENCY_CODES, ZERO_DECIMAL, formatMoney } from "@/lib/currencies";
import { BUTTON_NAME_MAX, buttonName, buttonPrice } from "@/lib/button-input";
import Modal from "@/components/ui/Modal";
import { Button, Field, inputClass as fieldClass } from "@/components/ui/controls";
import { usePopup } from "@/components/PopupContext";
import { useToast } from "@/components/ToastContext";
import EmbedPreview from "@/components/dash/EmbedPreview";

export function buttonFormErrors({ name, price, currency }) {
  return { name: buttonName(name).error ?? null, price: buttonPrice(price, currency).error ?? null };
}

const priceText = (price, currency) => Number(price).toFixed(ZERO_DECIMAL.has(currency) ? 0 : 2);

function EditButtonModal({ button, onClose }) {
  const router = useRouter();
  const { toast } = useToast();
  const [name, setName] = useState(button.name);
  const [price, setPrice] = useState(priceText(button.price, button.currency));
  const [currency, setCurrency] = useState(button.currency);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const errors = buttonFormErrors({ name, price, currency });
  const invalid = Boolean(errors.name || errors.price);

  const save = async () => {
    setTouched(true);
    if (invalid || busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/buttons/${button.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, price, currency }),
      });
      const data = await response.json().catch(() => ({ error: true }));
      if (data.error) {
        setError(data.message || "Could not save the button. Try again.");
      } else {
        toast("Button updated", `${data.button.name} now costs ${formatMoney(data.button.price, data.button.currency)}.`, { type: "success" });
        onClose();
        router.refresh();
      }
    } catch {
      setError("Could not reach quickpay. Check your connection and try again.");
    }
    setBusy(false);
  };

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      size="sm"
      title="Edit button"
      description="The embed snippet stays the same. Buyers see the new name and price the next time the page loads, and checkouts still open at the old price are closed."
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save} busy={busy} disabled={touched && invalid}>
            Save changes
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
        <Field label="Name" error={touched ? errors.name : null} hint={`Up to ${BUTTON_NAME_MAX} characters.`}>
          {({ id, invalid: bad }) => (
            <input
              id={id}
              value={name}
              maxLength={BUTTON_NAME_MAX}
              aria-invalid={bad || undefined}
              onChange={(event) => setName(event.target.value)}
              className={fieldClass}
            />
          )}
        </Field>
        <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
          <Field label="Price" error={touched ? errors.price : null}>
            {({ id, invalid: bad }) => (
              <input
                id={id}
                value={price}
                inputMode="decimal"
                autoComplete="off"
                aria-invalid={bad || undefined}
                onChange={(event) => setPrice(event.target.value)}
                className={`${fieldClass} tabular-nums`}
              />
            )}
          </Field>
          <Field label="Currency">
            {({ id }) => (
              <select id={id} value={currency} onChange={(event) => setCurrency(event.target.value)} className={fieldClass}>
                {CURRENCY_CODES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
        {error && (
          <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-300">
            {error}
          </p>
        )}
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  );
}

function EmbedSnippet({ websiteId, buttonId, origin }) {
  const { toast } = useToast();

  const snippet = `<quickpay-checkout-button
  website-id="${websiteId}"
  checkout-button-id="${buttonId}"
></quickpay-checkout-button>
<script src="${origin}/quickpay.v1.js"></script>`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(snippet);
      toast("Copied", "Embed snippet copied to your clipboard.", { type: "success" });
    } catch {
      toast("Could not copy", "Select the snippet and copy it by hand.", { type: "error" });
    }
  };

  return (
    <div className="qp-menu-in mt-4 min-w-0 rounded-xl border border-white/10 bg-black/40 p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="font-mono text-[10px] tracking-[0.25em] text-white/45">EMBED</p>
        <button
          onClick={copy}
          className="shrink-0 cursor-pointer rounded-lg border border-white/10 px-2.5 py-1 text-xs font-bold text-[#b66dff] duration-200 hover:border-[#b66dff]/40 hover:text-white"
        >
          Copy
        </button>
      </div>
      <pre className="mt-3 min-w-0 whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-white/60">
        <code>{snippet}</code>
      </pre>
      <EmbedPreview websiteId={websiteId} buttonId={buttonId} />
    </div>
  );
}

export default function WebsiteButtons({ websiteId, buttons, origin }) {
  const router = useRouter();
  const { showPopup } = usePopup();
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState("PLN");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(null);
  const [editing, setEditing] = useState(null);

  const create = async (event) => {
    event.preventDefault();
    if (busy) return;

    const errors = buttonFormErrors({ name, price, currency });
    if (errors.name || errors.price) {
      setError(errors.name || errors.price);
      return;
    }

    setBusy(true);
    setError(null);

    try {
      const response = await fetch(`/api/websites/${websiteId}/buttons`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, price, currency }),
      });
      const data = await response.json();

      if (data.error) {
        setError(data.message);
      } else {
        setName("");
        setPrice("");
        toast("Button added", `${name} is ready to embed.`, { type: "success" });
        router.refresh();
      }
    } catch {
      setError("Could not create the button. Check your connection and try again.");
    }

    setBusy(false);
  };

  const remove = (buttonId, buttonName) => {
    const doDelete = async () => {
      setBusy(true);
      try {
        const res = await fetch(`/api/buttons/${buttonId}`, { method: "DELETE" });
        const data = await res.json().catch(() => ({}));
        if (data.error) {
          toast("Could not delete the button", data.message || "Try again in a moment.", { type: "error" });
        } else {
          toast("Button deleted", `${buttonName} can no longer be embedded.`);
          router.refresh();
        }
      } catch {
        toast("Could not delete the button", "Check your connection and try again.", { type: "error" });
      } finally {
        setBusy(false);
      }
    };

    showPopup(
      "Delete this button?",
      <>
        <b>{buttonName}</b> and its embed snippet will stop working wherever it is placed, and checkouts still open for it
        are closed. Sales stay in your history. This cannot be undone.
      </>,
      null,
      null,
      doDelete,
      "Delete button",
      "Keep it",
      true
    );
  };

  const inputClass =
    "w-full rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-medium text-white outline-none duration-200 placeholder:text-white/25 focus:border-[#b66dff]/40";

  return (
    <section aria-labelledby="buttons-title" className="min-w-0 rounded-2xl border border-white/10 bg-[#0d0a12] p-6 sm:p-8">
      <h2 id="buttons-title" className="text-xl font-bold text-white">
        Checkout buttons
      </h2>
      <p className="mt-2 text-sm font-medium text-white/50">
        Each button is one thing you sell. Paste its snippet wherever you want it to appear.
      </p>

      <form onSubmit={create} className="mt-6 flex flex-col gap-3 sm:flex-row" noValidate>
        <label htmlFor="button-name" className="sr-only">
          Item name
        </label>
        <input
          id="button-name"
          required
          maxLength={BUTTON_NAME_MAX}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error ? "button-error" : undefined}
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="What are you selling?"
          className={inputClass}
        />
        <label htmlFor="button-price" className="sr-only">
          Price
        </label>
        <input
          id="button-price"
          required
          value={price}
          onChange={(event) => setPrice(event.target.value)}
          placeholder="9.99"
          inputMode="decimal"
          className={`${inputClass} sm:w-32`}
        />
        <label htmlFor="button-currency" className="sr-only">
          Currency
        </label>
        <select
          id="button-currency"
          value={currency}
          onChange={(event) => setCurrency(event.target.value)}
          className={`${inputClass} sm:w-28`}
        >
          {CURRENCY_CODES.map((code) => (
            <option key={code} value={code}>{code}</option>
          ))}
        </select>
        <button
          type="submit"
          disabled={busy}
          className="shrink-0 cursor-pointer rounded-xl bg-[#611aa8] px-5 py-2.5 text-sm font-bold text-white outline-none duration-200 hover:bg-[#7a2bcc] focus-visible:ring-2 focus-visible:ring-[#b66dff]/60 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? "Adding..." : "Add button"}
        </button>
      </form>

      {error && (
        <p id="button-error" role="alert" className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-300">
          {error}
        </p>
      )}

      <div className="mt-6 grid min-w-0 gap-2">
        {buttons.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/10 px-4 py-10 text-center">
            <p className="text-sm font-bold text-white/75">No buttons yet</p>
            <p className="mx-auto mt-1 max-w-sm text-sm font-medium text-white/45">
              Name what you sell and set a price above. You get a snippet to paste into your page.
            </p>
          </div>
        ) : (
          buttons.map((button) => (
            <div key={button.id} className="min-w-0 rounded-xl border border-white/10 bg-white/5 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold text-white">{button.name}</p>
                  <p className="mt-1 truncate font-mono text-xs text-white/40">{button.id}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="font-bold tabular-nums text-white">{formatMoney(button.price, button.currency)}</span>
                  <button
                    type="button"
                    aria-expanded={expanded === button.id}
                    onClick={() => setExpanded(expanded === button.id ? null : button.id)}
                    className="cursor-pointer rounded-lg border border-white/10 px-3 py-1.5 text-xs font-bold text-white/70 duration-200 hover:border-[#b66dff]/40 hover:text-white"
                  >
                    {expanded === button.id ? "Hide" : "Embed"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(button)}
                    disabled={busy}
                    aria-label={`Edit ${button.name}`}
                    className="cursor-pointer rounded-lg border border-white/10 px-3 py-1.5 text-xs font-bold text-white/70 duration-200 hover:border-[#b66dff]/40 hover:text-white disabled:opacity-50"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(button.id, button.name)}
                    disabled={busy}
                    aria-label={`Delete ${button.name}`}
                    className="cursor-pointer rounded-lg border border-white/10 px-3 py-1.5 text-xs font-bold text-white/40 duration-200 hover:border-red-500/40 hover:text-red-400 disabled:opacity-50"
                  >
                    Delete
                  </button>
                </div>
              </div>

              {expanded === button.id && (
                <EmbedSnippet websiteId={websiteId} buttonId={button.id} origin={origin} />
              )}
            </div>
          ))
        )}
      </div>

      {editing && <EditButtonModal key={editing.id} button={editing} onClose={() => setEditing(null)} />}
    </section>
  );
}
