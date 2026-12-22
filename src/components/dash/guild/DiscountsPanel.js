"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button, EmptyState, Switch } from "@/components/ui/controls";
import { CodeDetails, CodeModal, discountText } from "@/components/dash/WebsiteDiscounts";
import { codeState } from "@/lib/discounts";
import { usePopup } from "@/components/PopupContext";
import { useToast } from "@/components/ToastContext";
import { useT } from "@/components/i18n/I18nProvider";
import { useSetup } from "@/components/dash/setup/useSetup";

export default function DiscountsPanel({ initialCodes, products = [], promotions = null, defaultCurrency = "PLN" }) {
  const t = useT();
  const router = useRouter();
  const { confirm } = usePopup();
  const { toast } = useToast();
  const setup = useSetup("discount");

  const [source, setSource] = useState(initialCodes);
  const [codes, setCodes] = useState(initialCodes ?? []);
  const [editing, setEditing] = useState(null);
  const [toggling, setToggling] = useState(() => new Set());
  const [now] = useState(() => Date.now());
  const names = new Map(products.map((product) => [product.id, product.name]));

  if (initialCodes !== source) {
    setSource(initialCodes);
    setCodes(initialCodes ?? []);
  }

  const replace = (next) => setCodes((prev) => prev.map((c) => (c.id === next.id ? { ...c, ...next } : c)));

  const toggle = async (code, active) => {
    if (toggling.has(code.id)) return;
    setToggling((prev) => new Set(prev).add(code.id));
    replace({ id: code.id, active });
    try {
      const response = await fetch(`/api/codes/${code.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active }),
      });
      const body = await response.json().catch(() => ({ error: true }));
      if (body.error) {
        replace({ id: code.id, active: !active });
        toast(t("Could not update code"), t.api(body.message, "Try again in a moment."), { type: "error" });
      } else {
        if (body.code) replace(body.code);
        toast(active ? t("Code turned on") : t("Code turned off"), active ? t("{code} works at checkout again.", { code: code.code }) : t("{code} no longer works at checkout.", { code: code.code }), {
          type: "success",
        });
        router.refresh();
      }
    } catch {
      replace({ id: code.id, active: !active });
      toast(t("Could not update code"), t("Check your connection and try again."), { type: "error" });
    }
    setToggling((prev) => {
      const next = new Set(prev);
      next.delete(code.id);
      return next;
    });
  };

  const remove = (code) =>
    confirm({
      title: t("Delete this code?"),
      description: <>{t("{code} stops working at checkout right away. This can't be undone.", { code: <b>{code.code}</b> })}</>,
      confirmText: t("Delete code"),
      cancelText: t("Keep it"),
      destructive: true,
      onConfirm: async () => {
        let body;
        try {
          const response = await fetch(`/api/codes/${code.id}`, { method: "DELETE" });
          body = await response.json().catch(() => ({ error: true }));
        } catch {
          throw new Error(t("Could not reach the server. Check your connection."));
        }
        if (body.error) throw new Error(t.api(body.message, "Could not delete the code."));
        setCodes((prev) => prev.filter((c) => c.id !== code.id));
        toast(t("Code deleted"), t("{code} no longer works.", { code: code.code }));
        router.refresh();
      },
    });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-medium text-white/50">
          {t("Buyers use {command} in Discord.", { command: <span className="font-mono text-white/70">/buy code:SUMMER20</span> })}
        </p>
        {codes.length > 0 && (
          <Button variant="primary" onClick={setup.start}>
            {t("New code")}
          </Button>
        )}
      </div>

      {codes.length === 0 ? (
        <EmptyState
          title={t("No discount codes yet")}
          action={
            <Button variant="primary" onClick={setup.start}>
              {t("Create a code")}
            </Button>
          }
        >
          {t("Pick a percent off and an optional limit, then share the code with your members.")}
        </EmptyState>
      ) : (
        <ul className="grid grid-cols-1 gap-2">
          {codes.map((code) => {
            const state = codeState(code, new Date(now));
            const muted = state !== "live";
            return (
              <li
                key={code.id}
                className={`flex flex-col gap-3 rounded-qp-panel border bg-qp-surface p-4 transition-colors duration-200 sm:flex-row sm:items-center sm:justify-between sm:px-5 ${
                  muted ? "border-dashed border-qp-line" : "border-qp-line hover:border-white/20"
                }`}
              >
                <div className={`flex min-w-0 flex-1 flex-col gap-1.5 ${muted ? "opacity-60" : ""}`}>
                  <CodeDetails code={code} state={state} names={names} />
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Switch
                    size="sm"
                    on={code.active}
                    disabled={toggling.has(code.id)}
                    onChange={(next) => toggle(code, next)}
                    label={code.active ? t("Turn off {code}", { code: code.code }) : t("Turn on {code}", { code: code.code })}
                  />
                  <Button size="sm" onClick={() => setEditing(code)}>
                    {t("Edit")}
                  </Button>
                  <Button size="sm" variant="dangerGhost" onClick={() => remove(code)}>
                    {t("Delete")}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {editing && (
        <CodeModal
          key={editing.id}
          url={`/api/codes/${editing.id}`}
          buttons={products}
          defaultCurrency={defaultCurrency}
          access={promotions ?? undefined}
          code={codes.find((c) => c.id === editing.id) ?? editing}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            replace(saved);
            setEditing(null);
            toast(t("Code updated"), t("{code} gives {discount} off.", { code: saved.code, discount: discountText(saved, t).slice(1) }), { type: "success" });
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
