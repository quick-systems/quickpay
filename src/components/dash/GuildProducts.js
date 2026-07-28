"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CURRENCY_CODES } from "@/lib/currencies";
import { usePopup } from "@/components/PopupContext";
import { useToast } from "@/components/ToastContext";
import { escapeHtml } from "@/lib/utils";

export default function GuildProducts({ guildId, products }) {
  const router = useRouter();
  const { showPopup } = usePopup();
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState("PLN");
  const [roleId, setRoleId] = useState("");
  const [deliveryMessage, setDeliveryMessage] = useState("");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const create = async (event) => {
    event.preventDefault();
    if (busy) return;

    setBusy(true);
    setError(null);

    try {
      const response = await fetch(`/api/guilds/${guildId}/products`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, price, currency, grantRoleId: roleId, deliveryMessage }),
      });
      const data = await response.json();

      if (data.error) {
        setError(data.message);
      } else {
        setName("");
        setPrice("");
        setRoleId("");
        setDeliveryMessage("");
        toast("Product added", `${name} is now for sale.`, { type: "success" });
        router.refresh();
      }
    } catch {
      setError("Could not create the product.");
    }

    setBusy(false);
  };

  const remove = (productId, productName) => {
    const doDelete = async () => {
      setBusy(true);
      try {
        const res = await fetch(`/api/products/${productId}`, { method: "DELETE" });
        const data = await res.json().catch(() => ({}));
        if (data.error) {
          toast("Couldn't delete product", "", { type: "error" });
        } else {
          toast("Product deleted", `${productName} is no longer for sale.`);
          router.refresh();
        }
      } catch {
        toast("Couldn't delete product", "", { type: "error" });
      } finally {
        setBusy(false);
      }
    };

    showPopup(
      "Delete this product?",
      `<b>${escapeHtml(productName)}</b> will be removed from this server. This cannot be undone.`,
      null,
      null,
      doDelete,
      "Delete product",
      "Keep it",
      true
    );
  };

  const inputClass =
    "w-full rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-medium text-white outline-none duration-200 placeholder:text-white/25 focus:border-[#b66dff]/40";

  return (
    <div className="min-w-0 rounded-2xl border border-white/10 bg-[#0d0a12] p-8">
      <h2 className="text-xl font-bold text-white">Products</h2>
      <p className="mt-2 text-sm font-medium text-white/50">
        What members can buy in this server. After payment the bot grants a role, DMs the buyer a message (a key,
        a link, instructions), or both - set at least one.
      </p>

      <form onSubmit={create} className="mt-6 flex flex-col gap-3">
        <div className="flex flex-col gap-3 sm:flex-row">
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
        </div>

        <input
          value={roleId}
          onChange={(event) => setRoleId(event.target.value)}
          placeholder="Role ID to grant (optional)"
          className={`${inputClass} font-mono`}
        />
        <textarea
          value={deliveryMessage}
          onChange={(event) => setDeliveryMessage(event.target.value)}
          placeholder="Message DM'd to the buyer (optional) - a key, a link, instructions..."
          rows={3}
          maxLength={1500}
          className={`${inputClass} resize-y`}
        />
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={busy}
            className="shrink-0 cursor-pointer rounded-xl bg-[#611aa8] px-6 py-2.5 text-sm font-bold text-white duration-200 hover:bg-[#7a2bcc] disabled:cursor-not-allowed disabled:opacity-50"
          >
            Add product
          </button>
        </div>
      </form>

      {error && (
        <p className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-400">
          {error}
        </p>
      )}

      <div className="mt-6 grid min-w-0 gap-2">
        {products.length === 0 ? (
          <p className="rounded-xl border border-dashed border-white/10 px-4 py-10 text-center text-sm font-medium text-white/30">
            Nothing for sale in this server yet.
          </p>
        ) : (
          products.map((product) => (
            <div
              key={product.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/5 p-4"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold text-white">{product.name}</p>
                <p className="mt-1 truncate font-mono text-xs text-white/30">
                  {[product.grantRoleId ? `role ${product.grantRoleId}` : null, product.deliveryMessage ? "DM message" : null]
                    .filter(Boolean)
                    .join(" · ") || product.id}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="font-bold text-white">
                  {product.price.toFixed(2)} {product.currency}
                </span>
                <button
                  onClick={() => remove(product.id, product.name)}
                  disabled={busy}
                  className="cursor-pointer rounded-lg border border-white/10 px-3 py-1.5 text-xs font-bold text-white/40 duration-200 hover:border-red-500/40 hover:text-red-400 disabled:opacity-50"
                >
                  Delete
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
