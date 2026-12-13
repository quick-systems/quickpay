"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { Badge, Button, EmptyState, Notice } from "@/components/ui/controls";
import { usePopup } from "@/components/PopupContext";
import { useToast } from "@/components/ToastContext";
import { formatMoney } from "@/lib/currencies";
import ProductEditor from "@/components/dash/guild/ProductEditor";
import CodesManager from "@/components/dash/guild/CodesManager";

const roleColor = (color) => (color ? `#${Number(color).toString(16).padStart(6, "0")}` : "#99aab5");

function durationLabel(days) {
  if (!days) return "forever";
  if (days % 365 === 0) return `${days / 365} year${days === 365 ? "" : "s"}`;
  if (days % 30 === 0) return `${days / 30} month${days === 30 ? "" : "s"}`;
  return `${days} day${days === 1 ? "" : "s"}`;
}

function StockBadge({ stock }) {
  if (!stock) return null;
  if (stock.available === 0) return <Badge tone="danger">Sold out</Badge>;
  if (stock.available <= 3) return <Badge tone="warning">{stock.available} codes left</Badge>;
  return <Badge>{stock.available} codes left</Badge>;
}

export default function ProductsPanel({ guildId, guildName, products, roles, rolesSynced, defaultCurrency = "PLN" }) {
  const router = useRouter();
  const { confirm } = usePopup();
  const { toast } = useToast();
  const [editing, setEditing] = useState(null);
  const [codesFor, setCodesFor] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [filter, setFilter] = useState("all");

  const visible = useMemo(() => {
    if (filter === "active") return products.filter((p) => p.active);
    if (filter === "paused") return products.filter((p) => !p.active);
    return products;
  }, [products, filter]);

  const patch = async (product, body, message) => {
    setBusyId(product.id);
    try {
      const response = await fetch(`/api/products/${product.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (data.error) toast("Could not update product", data.message, { type: "error" });
      else {
        toast(message, "", { type: "success" });
        router.refresh();
      }
    } catch {
      toast("Could not update product", "Check your connection and try again.", { type: "error" });
    }
    setBusyId(null);
  };

  const remove = (product) =>
    confirm({
      title: "Delete this product?",
      description: (
        <>
          <b>{product.name}</b> disappears from /buy and from this list. Orders already paid stay in your sales history.
          {product.useCodes ? " Unsold codes are deleted with it." : ""}
        </>
      ),
      confirmText: "Delete product",
      cancelText: "Keep it",
      destructive: true,
      onConfirm: async () => {
        const response = await fetch(`/api/products/${product.id}`, { method: "DELETE" });
        const data = await response.json().catch(() => ({}));
        if (data.error) throw new Error(data.message || "Could not delete the product");
        toast("Product deleted", `${product.name} is no longer for sale.`);
        router.refresh();
      },
    });

  const duplicate = (product) =>
    setEditing({
      ...product,
      id: null,
      name: `${product.name} (copy)`.slice(0, 80),
      active: false,
      stock: null,
    });

  const rolesNotice = rolesSynced ? null : (
    <Notice tone="neutral" title="Role list not available yet">
      Restart or update the quickpay bot so it can share this server&apos;s roles. Until then roles are entered by ID and
      checked by the bot when it hands them out.
    </Notice>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 rounded-xl border border-white/10 bg-white/5 p-1" role="group" aria-label="Filter products">
          {[
            ["all", "All"],
            ["active", "On sale"],
            ["paused", "Paused"],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
              className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold transition-colors duration-200 ${
                filter === key ? "bg-white/10 text-white" : "text-white/45 hover:text-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <Button variant="primary" onClick={() => setEditing({ currency: defaultCurrency })}>
          <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
            <path d="M10 4v12M4 10h12" strokeLinecap="round" />
          </svg>
          New product
        </Button>
      </div>

      {rolesNotice}

      {products.length === 0 ? (
        <EmptyState
          title="Nothing for sale yet"
          action={
            <Button variant="primary" onClick={() => setEditing({ currency: defaultCurrency })}>
              Create your first product
            </Button>
          }
        >
          Sell a role, a timed membership, license keys or a private message. Members buy with /buy in {guildName}.
        </EmptyState>
      ) : visible.length === 0 ? (
        <EmptyState title={filter === "paused" ? "No paused products" : "No products on sale"} />
      ) : (
        <ul className="grid grid-cols-1 gap-3">
          {visible.map((product) => (
            <li
              key={product.id}
              className={`rounded-2xl border bg-[#0d0d0f] p-5 transition-colors duration-200 ${
                product.active ? "border-white/10 hover:border-white/20" : "border-dashed border-white/10"
              }`}
            >
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className={`truncate text-base font-bold ${product.active ? "text-white" : "text-white/50"}`}>
                      {product.name}
                    </h3>
                    {!product.active && <Badge>Paused</Badge>}
                    <StockBadge stock={product.stock} />
                  </div>
                  {product.description && (
                    <p className="mt-1 line-clamp-2 text-sm font-medium text-white/45">{product.description}</p>
                  )}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {product.grantRoleId && (
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/5 px-2 py-1 text-xs font-bold text-white/70">
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: roleColor(product.role?.color) }} />
                        @{product.role?.name ?? product.grantRoleId}
                        <span className="font-medium text-white/40">· {durationLabel(product.roleDurationDays)}</span>
                      </span>
                    )}
                    {product.useCodes && (
                      <span className="rounded-lg bg-white/5 px-2 py-1 text-xs font-bold text-white/70">Unique code</span>
                    )}
                    {product.deliveryMessage && (
                      <span className="rounded-lg bg-white/5 px-2 py-1 text-xs font-bold text-white/70">DM message</span>
                    )}
                    {product.perUserLimit && (
                      <span className="rounded-lg bg-white/5 px-2 py-1 text-xs font-medium text-white/50">
                        {product.perUserLimit === 1 ? "Once per buyer" : `Max ${product.perUserLimit} per buyer`}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 flex-row items-center justify-between gap-4 sm:flex-col sm:items-end">
                  <div className="text-left sm:text-right">
                    <p className="text-lg font-black text-white">{formatMoney(product.price, product.currency)}</p>
                    <p className="text-xs font-medium text-white/35">
                      {product.sold} sold
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/5 pt-4">
                <Button size="sm" onClick={() => setEditing(product)}>
                  Edit
                </Button>
                {product.useCodes && (
                  <Button size="sm" onClick={() => setCodesFor(product)}>
                    Manage codes
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  busy={busyId === product.id}
                  onClick={() =>
                    patch(product, { active: !product.active }, product.active ? "Product paused" : "Product back on sale")
                  }
                >
                  {product.active ? "Pause" : "Resume sales"}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => duplicate(product)}>
                  Duplicate
                </Button>
                <Button size="sm" variant="dangerGhost" className="sm:ml-auto" onClick={() => remove(product)}>
                  Delete
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <ProductEditor
        open={editing !== null}
        guildId={guildId}
        guildName={guildName}
        product={editing}
        roles={roles}
        rolesSynced={rolesSynced}
        onClose={() => setEditing(null)}
        onManageCodes={(product) => {
          setEditing(null);
          setCodesFor(product);
        }}
        onSaved={(product, created) => {
          setEditing(null);
          router.refresh();
          if (created && product.useCodes) setCodesFor({ ...product, stock: { available: 0, reserved: 0, sold: 0 } });
        }}
      />

      <CodesManager product={codesFor} onClose={() => setCodesFor(null)} onChanged={() => router.refresh()} />
    </div>
  );
}
