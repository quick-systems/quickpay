"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CURRENCY_CODES } from "@/lib/currencies";
import { usePopup } from "@/components/PopupContext";
import { useToast } from "@/components/ToastContext";
import { escapeHtml } from "@/lib/utils";

function EmbedSnippet({ websiteId, buttonId, origin }) {
  const { toast } = useToast();

  // Split across lines: one long tag forced the card wider than the page.
  const snippet = `<quickpay-checkout-button
  website-id="${websiteId}"
  checkout-button-id="${buttonId}"
></quickpay-checkout-button>
<script src="${origin}/quickpay.v1.js"></script>`;

  const copy = async () => {
    await navigator.clipboard.writeText(snippet);
    toast("Copied", "Embed snippet copied to your clipboard.");
  };

  return (
    <div className="mt-4 min-w-0 rounded-xl border border-white/10 bg-black/40 p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="font-mono text-[10px] tracking-[0.25em] text-white/30">EMBED</p>
        <button
          onClick={copy}
          className="shrink-0 cursor-pointer rounded-lg border border-white/10 px-2.5 py-1 text-xs font-bold text-[#b66dff] duration-200 hover:border-[#b66dff]/40 hover:text-white"
        >
          Copy
        </button>
      </div>
      {/* break-words keeps a long id from widening the whole card */}
      <pre className="mt-3 min-w-0 whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-white/60">
        <code>{snippet}</code>
      </pre>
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

  const create = async (event) => {
    event.preventDefault();
    if (busy) return;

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
      setError("Could not create the button.");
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
          toast("Couldn't delete button", "", { type: "error" });
        } else {
          toast("Button deleted", `${buttonName} can no longer be embedded.`);
          router.refresh();
        }
      } catch {
        toast("Couldn't delete button", "", { type: "error" });
      } finally {
        setBusy(false);
      }
    };

    showPopup(
      "Delete this button?",
      `<b>${escapeHtml(buttonName)}</b> and its embed snippet will stop working wherever it is placed. This cannot be undone.`,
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
    <div className="min-w-0 rounded-2xl border border-white/10 bg-[#0d0a12] p-8">
      <h2 className="text-xl font-bold text-white">Checkout buttons</h2>
      <p className="mt-2 text-sm font-medium text-white/50">
        Each button is one thing you sell. Paste its snippet wherever you want it to appear.
      </p>

      <form onSubmit={create} className="mt-6 flex flex-col gap-3 sm:flex-row">
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="What are you selling?"
          className={inputClass}
        />
        <input
          value={price}
          onChange={(event) => setPrice(event.target.value)}
          placeholder="9.99"
          inputMode="decimal"
          className={`${inputClass} sm:w-32`}
        />
        <select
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
          className="shrink-0 cursor-pointer rounded-xl bg-[#611aa8] px-5 py-2.5 text-sm font-bold text-white duration-200 hover:bg-[#7a2bcc] disabled:cursor-not-allowed disabled:opacity-50"
        >
          Add
        </button>
      </form>

      {error && (
        <p className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-400">
          {error}
        </p>
      )}

      <div className="mt-6 grid min-w-0 gap-2">
        {buttons.length === 0 ? (
          <p className="rounded-xl border border-dashed border-white/10 px-4 py-10 text-center text-sm font-medium text-white/30">
            No buttons yet.
          </p>
        ) : (
          buttons.map((button) => (
            <div key={button.id} className="min-w-0 rounded-xl border border-white/10 bg-white/5 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold text-white">{button.name}</p>
                  <p className="mt-1 truncate font-mono text-xs text-white/30">{button.id}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="font-bold text-white">
                    {button.price.toFixed(2)} {button.currency}
                  </span>
                  <button
                    onClick={() => setExpanded(expanded === button.id ? null : button.id)}
                    className="cursor-pointer rounded-lg border border-white/10 px-3 py-1.5 text-xs font-bold text-white/70 duration-200 hover:border-[#b66dff]/40 hover:text-white"
                  >
                    {expanded === button.id ? "Hide" : "Embed"}
                  </button>
                  <button
                    onClick={() => remove(button.id, button.name)}
                    disabled={busy}
                    aria-label="Delete button"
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
    </div>
  );
}
