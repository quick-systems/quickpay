"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { Badge, Button, EmptyState, Notice } from "@/components/ui/controls";
import { segmentClass, segmentGroupClass } from "@/components/ui/styles";
import { usePopup } from "@/components/PopupContext";
import { useToast } from "@/components/ToastContext";
import { useT } from "@/components/i18n/I18nProvider";
import ProductEditor from "@/components/dash/guild/ProductEditor";
import CodesManager from "@/components/dash/guild/CodesManager";

const roleColor = (color) => (color ? `#${Number(color).toString(16).padStart(6, "0")}` : "#99aab5");

function durationLabel(days, t) {
  if (!days) return t("forever");
  if (days % 365 === 0) return t.n(days / 365, "{count} year", "{count} years");
  if (days % 30 === 0) return t.n(days / 30, "{count} month", "{count} months");
  return t.n(days, "{count} day", "{count} days");
}

function StockBadge({ stock }) {
  const t = useT();
  if (!stock) return null;
  if (stock.available === 0) return <Badge tone="danger">{t("Sold out")}</Badge>;
  const left = t.n(stock.available, "{count} codes left", "{count} codes left");
  if (stock.available <= 3) return <Badge tone="warning">{left}</Badge>;
  return <Badge>{left}</Badge>;
}

export default function ProductsPanel({ guildId, guildName, locale = "en", products, roles, rolesSynced, defaultCurrency = "PLN" }) {
  const t = useT();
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
      if (data.error) toast(t("Could not update product"), t.api(data.message), { type: "error" });
      else {
        toast(message, "", { type: "success" });
        router.refresh();
      }
    } catch {
      toast(t("Could not update product"), t("Check your connection and try again."), { type: "error" });
    }
    setBusyId(null);
  };

  const remove = (product) =>
    confirm({
      title: t("Delete this product?"),
      description: (
        <>
          {t("{name} disappears from /buy and from this list. Orders already paid stay in your sales history.", { name: <b>{product.name}</b> })}
          {product.useCodes ? ` ${t("Unsold codes are deleted with it.")}` : ""}
        </>
      ),
      confirmText: t("Delete product"),
      cancelText: t("Keep it"),
      destructive: true,
      onConfirm: async () => {
        const response = await fetch(`/api/products/${product.id}`, { method: "DELETE" });
        const data = await response.json().catch(() => ({}));
        if (data.error) throw new Error(t.api(data.message, "Could not delete the product"));
        toast(t("Product deleted"), t("{name} is no longer for sale.", { name: product.name }));
        router.refresh();
      },
    });

  const duplicate = (product) =>
    setEditing({
      ...product,
      id: null,
      name: t("{name} (copy)", { name: product.name }).slice(0, 80),
      active: false,
      stock: null,
    });

  const rolesNotice = rolesSynced ? null : (
    <Notice tone="neutral" title={t("Role list not available yet")}>
      {t("Restart or update the quickpay bot so it can share this server's roles. Until then roles are entered by ID and checked by the bot when it hands them out.")}
    </Notice>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className={segmentGroupClass} role="group" aria-label={t("Filter products")}>
          {[
            ["all", t("All")],
            ["active", t("On sale")],
            ["paused", t("products::Paused")],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
              className={segmentClass(filter === key)}
            >
              {label}
            </button>
          ))}
        </div>
        <Button variant="primary" onClick={() => setEditing({ currency: defaultCurrency })}>
          <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
            <path d="M10 4v12M4 10h12" strokeLinecap="round" />
          </svg>
          {t("New product")}
        </Button>
      </div>

      {rolesNotice}

      {products.length === 0 ? (
        <EmptyState
          title={t("Nothing for sale yet")}
          action={
            <Button variant="primary" onClick={() => setEditing({ currency: defaultCurrency })}>
              {t("Create your first product")}
            </Button>
          }
        >
          {t("Sell a role, a timed membership, license keys or a private message. Members buy with /buy in {server}.", { server: guildName })}
        </EmptyState>
      ) : visible.length === 0 ? (
        <EmptyState title={filter === "paused" ? t("No paused products") : t("No products on sale")} />
      ) : (
        <ul className="grid grid-cols-1 gap-3">
          {visible.map((product) => (
            <li
              key={product.id}
              className={`rounded-qp-panel border bg-qp-surface p-5 transition-colors duration-200 ${
                product.active ? "border-qp-line hover:border-white/20" : "border-dashed border-qp-line"
              }`}
            >
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className={`truncate text-base font-semibold ${product.active ? "text-white" : "text-white/50"}`}>
                      {product.name}
                    </h3>
                    {!product.active && <Badge>{t("Paused")}</Badge>}
                    <StockBadge stock={product.stock} />
                  </div>
                  {product.description && (
                    <p className="mt-1 line-clamp-2 text-sm font-medium text-white/45">{product.description}</p>
                  )}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {product.grantRoleId && (
                      <span className="inline-flex items-center gap-1.5 rounded-qp-small bg-white/5 px-2 py-1 text-xs font-semibold text-white/70">
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: roleColor(product.role?.color) }} />
                        @{product.role?.name ?? product.grantRoleId}
                        <span className="font-medium text-white/40">· {durationLabel(product.roleDurationDays, t)}</span>
                      </span>
                    )}
                    {product.useCodes && (
                      <span className="rounded-qp-small bg-white/5 px-2 py-1 text-xs font-semibold text-white/70">{t("Unique code")}</span>
                    )}
                    {product.deliveryMessage && (
                      <span className="rounded-qp-small bg-white/5 px-2 py-1 text-xs font-semibold text-white/70">{t("DM message")}</span>
                    )}
                    {product.perUserLimit && (
                      <span className="rounded-qp-small bg-white/5 px-2 py-1 text-xs font-medium text-white/50">
                        {product.perUserLimit === 1 ? t("Once per buyer") : t("Max {count} per buyer", { count: product.perUserLimit })}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 flex-row items-center justify-between gap-4 sm:flex-col sm:items-end">
                  <div className="text-left sm:text-right">
                    <p className="text-lg font-semibold text-white">{t.money(product.price, product.currency)}</p>
                    <p className="text-xs font-medium text-white/35">
                      {t("{count} sold", { count: product.sold })}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/5 pt-4">
                <Button size="sm" onClick={() => setEditing(product)}>
                  {t("Edit")}
                </Button>
                {product.useCodes && (
                  <Button size="sm" onClick={() => setCodesFor(product)}>
                    {t("Manage codes")}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  busy={busyId === product.id}
                  onClick={() =>
                    patch(product, { active: !product.active }, product.active ? t("Product paused") : t("Product back on sale"))
                  }
                >
                  {product.active ? t("Pause") : t("Resume sales")}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => duplicate(product)}>
                  {t("Duplicate")}
                </Button>
                <Button size="sm" variant="dangerGhost" className="sm:ml-auto" onClick={() => remove(product)}>
                  {t("Delete")}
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
        locale={locale}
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
