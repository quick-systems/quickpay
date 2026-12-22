"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import Modal from "@/components/ui/Modal";
import { Badge, Button, CopyButton, EmptyState, Field, Notice, Spinner, Switch, inputClass } from "@/components/ui/controls";
import { Skeleton } from "@/components/Skeleton";
import { dangerIconButtonClass, iconButtonClass } from "@/components/ui/styles";
import { usePopup } from "@/components/PopupContext";
import { useToast } from "@/components/ToastContext";
import { useT } from "@/components/i18n/I18nProvider";
import { msg } from "@/lib/i18n";

const MAX_CODE_LENGTH = 500;
const MAX_PER_UPLOAD = 1000;
const MAX_FILE_BYTES = 1024 * 1024;
const RENDER_CAP = 200;

const mask = (code) =>
  code.length <= 6 ? "•".repeat(code.length) : `${code.slice(0, 3)}${"•".repeat(Math.min(8, code.length - 6))}${code.slice(-3)}`;

const formatDate = (iso, t) => (iso ? t.date(iso, { dateStyle: "medium", timeStyle: "short" }, "en-US") : t("Unknown date"));

function onlyWhenTopmost(close) {
  return () => {
    if (document.querySelectorAll('[role="dialog"][aria-modal="true"]').length > 1) return;
    close?.();
  };
}

function parseDraft(text, existing) {
  const seen = new Set();
  let fresh = 0;
  let repeats = 0;
  let inStock = 0;
  let tooLong = 0;
  for (const line of text.split(/\r?\n/)) {
    const code = line.trim();
    if (!code) continue;
    if (code.length > MAX_CODE_LENGTH) {
      tooLong += 1;
      continue;
    }
    if (seen.has(code)) {
      repeats += 1;
      continue;
    }
    seen.add(code);
    if (existing.has(code)) inStock += 1;
    else fresh += 1;
  }
  return { fresh, repeats, inStock, tooLong, unique: seen.size };
}

function firstCell(line) {
  return line
    .split(/[,;\t]/)[0]
    .trim()
    .replace(/^"(.*)"$/, "$1")
    .trim();
}

function Icon({ name, className = "h-4 w-4" }) {
  const paths = {
    eye: (
      <>
        <path d="M1.5 10s3-6 8.5-6 8.5 6 8.5 6-3 6-8.5 6-8.5-6-8.5-6z" />
        <circle cx="10" cy="10" r="2.5" />
      </>
    ),
    eyeOff: (
      <>
        <path d="M3 3l14 14" />
        <path d="M8.2 4.3A8.6 8.6 0 0 1 10 4c5.5 0 8.5 6 8.5 6a14 14 0 0 1-2.4 3.2M5.4 5.6C2.9 7.2 1.5 10 1.5 10s3 6 8.5 6a8.3 8.3 0 0 0 4.2-1.1" />
        <path d="M8.2 8.3a2.5 2.5 0 0 0 3.5 3.5" />
      </>
    ),
    trash: <path d="M4 6h12M8 6V4h4v2M6 6l.8 10h6.4L14 6" />,
    upload: <path d="M10 13V3M6 7l4-4 4 4M4 13v3h12v-3" />,
    search: (
      <>
        <circle cx="9" cy="9" r="5.5" />
        <path d="M13 13l4 4" />
      </>
    ),
    chevron: <path d="M7 5l5 5-5 5" />,
  };
  return (
    <svg
      viewBox="0 0 20 20"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

const iconButton = iconButtonClass;
const dangerIconButton = dangerIconButtonClass;

function StockTile({ label, hint, value, tone }) {
  return (
    <div className="min-w-0 bg-qp-surface px-3 py-3 sm:px-4">
      <p className="truncate qp-label text-white/45">{label}</p>
      <p className={`mt-1 text-xl font-semibold ${tone ?? "text-white"}`}>{value ?? <Skeleton className="mt-1 h-5 w-10" />}</p>
      {hint && <p className="mt-0.5 truncate text-[11px] font-medium text-white/35">{hint}</p>}
    </div>
  );
}

function LoadingState() {
  const t = useT();
  return (
    <div className="flex flex-col gap-2" aria-busy="true" aria-label={t("Loading codes")}>
      {[0, 1, 2, 3].map((row) => (
        <div key={row} className="flex items-center justify-between gap-3 rounded-qp-control border border-qp-line px-4 py-3">
          <Skeleton className="h-3.5 w-40 max-w-[60%]" />
          <Skeleton className="h-6 w-20 rounded-qp-small" />
        </div>
      ))}
    </div>
  );
}

function CodesBody({ product, onChanged }) {
  const t = useT();
  const { confirm } = usePopup();
  const { toast } = useToast();
  const fileInput = useRef(null);

  const [nonce, setNonce] = useState(0);
  const [result, setResult] = useState({ nonce: -1, data: null, error: null });
  const [draft, setDraft] = useState("");
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [revealed, setRevealed] = useState(() => new Set());
  const [soldOpen, setSoldOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch(`/api/products/${product.id}/codes`)
      .then((response) => response.json())
      .then((body) => {
        if (!alive) return;
        if (body.error) setResult((prev) => ({ nonce, data: prev.data, error: body.message || msg("Could not load codes.") }));
        else setResult({ nonce, data: body, error: null });
      })
      .catch(() => {
        if (alive) setResult((prev) => ({ nonce, data: prev.data, error: msg("Could not load codes. Check your connection.") }));
      });
    return () => {
      alive = false;
    };
  }, [product.id, nonce]);

  const data = result.data;
  const pending = result.nonce !== nonce;
  const reload = () => setNonce((value) => value + 1);

  const existing = useMemo(() => new Set((data?.unsold ?? []).map((c) => c.code)), [data]);
  const parsed = useMemo(() => parseDraft(draft, existing), [draft, existing]);

  const filtered = useMemo(() => {
    const list = data?.unsold ?? [];
    const needle = query.trim().toLowerCase();
    return needle ? list.filter((c) => c.code.toLowerCase().includes(needle)) : list;
  }, [data, query]);

  const visible = filtered.slice(0, RENDER_CAP);
  const stock = data?.stock ?? product.stock ?? null;
  const totalUnsold = stock ? stock.available + stock.reserved : filtered.length;
  const shownTotal = query.trim() ? filtered.length : Math.max(totalUnsold, filtered.length);
  const loadedAll = !data || data.unsold.length >= totalUnsold;

  const tooMany = parsed.unique > MAX_PER_UPLOAD;
  const draftError = tooMany ? t("Add at most {max} codes at a time. This paste has {count}.", { max: MAX_PER_UPLOAD, count: parsed.unique }) : null;

  const summary = [
    parsed.fresh > 0 || parsed.unique === 0 ? t.n(parsed.fresh, "{count} new code ready", "{count} new codes ready") : null,
    parsed.inStock > 0 ? t("{count} already in stock", { count: parsed.inStock }) : null,
    parsed.repeats > 0 ? t.n(parsed.repeats, "{count} repeated line skipped", "{count} repeated lines skipped") : null,
    parsed.tooLong > 0 ? t("{count} over {max} characters skipped", { count: parsed.tooLong, max: MAX_CODE_LENGTH }) : null,
  ].filter(Boolean);

  const add = async (event) => {
    event.preventDefault();
    if (adding || parsed.unique === 0 || tooMany) return;
    setAdding(true);
    try {
      const response = await fetch(`/api/products/${product.id}/codes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codes: draft }),
      });
      const body = await response.json();
      if (body.error) {
        toast(t("Could not add codes"), t.api(body.message), { type: "error" });
      } else {
        const details = [
          body.duplicates > 0 ? t("{count} already existed", { count: body.duplicates }) : null,
          body.skippedTooLong > 0 ? t("{count} too long", { count: body.skippedTooLong }) : null,
          body.fulfilled > 0
            ? t.n(body.fulfilled, "{count} waiting order received a code", "{count} waiting orders received a code")
            : null,
        ].filter(Boolean);
        toast(
          body.added > 0 ? t.n(body.added, "{count} code added", "{count} codes added") : t("No new codes added"),
          details.join(". "),
          { type: body.added > 0 ? "success" : "default" }
        );
        setDraft("");
        if (body.stock) setResult((prev) => ({ ...prev, data: prev.data ? { ...prev.data, stock: body.stock } : prev.data }));
        reload();
        onChanged?.();
      }
    } catch {
      toast(t("Could not add codes"), t("Check your connection and try again."), { type: "error" });
    }
    setAdding(false);
  };

  const onFile = (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const isCsv = /\.csv$/i.test(file.name) || file.type === "text/csv";
    const isText = isCsv || /\.txt$/i.test(file.name) || file.type.startsWith("text/");
    if (!isText) {
      toast(t("Unsupported file"), t("Use a .txt or .csv file."), { type: "error" });
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      toast(t("File too large"), t("Use a file under 1 MB."), { type: "error" });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      let content = String(reader.result ?? "");
      if (content.includes("\u0000")) {
        toast(t("Unsupported file"), t("That file doesn't look like plain text."), { type: "error" });
        return;
      }
      if (isCsv) {
        const lines = content.split(/\r?\n/).map(firstCell);
        if (lines.length > 0 && /^codes?$/i.test(lines[0])) lines.shift();
        content = lines.join("\n");
      }
      content = content.replace(/\s+$/, "");
      if (!content) {
        toast(t("Empty file"), t("No codes found in that file."), { type: "error" });
        return;
      }
      setDraft((prev) => (prev.trim() ? `${prev.replace(/\s+$/, "")}\n${content}` : content));
    };
    reader.onerror = () => toast(t("Could not read file"), t("Try again or paste the codes instead."), { type: "error" });
    reader.readAsText(file);
  };

  const toggleReveal = (id) =>
    setRevealed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const remove = (code) =>
    confirm({
      title: t("Delete this code?"),
      description: (
        <>
          {t("{code} is removed from stock and can't be sold. This can't be undone.", {
            code: <span className="font-mono text-white">{mask(code.code)}</span>,
          })}
        </>
      ),
      confirmText: t("Delete code"),
      cancelText: t("Keep it"),
      destructive: true,
      onConfirm: async () => {
        let body;
        try {
          const response = await fetch(`/api/product-codes/${code.id}`, { method: "DELETE" });
          body = await response.json().catch(() => ({ error: !response.ok }));
        } catch {
          throw new Error(t("Could not reach the server. Check your connection."));
        }
        if (body.error) throw new Error(t.api(body.message, "Could not delete the code."));
        setResult((prev) => {
          if (!prev.data) return prev;
          const unsold = prev.data.unsold.filter((c) => c.id !== code.id);
          const nextStock = prev.data.stock
            ? { ...prev.data.stock, available: Math.max(0, prev.data.stock.available - 1) }
            : prev.data.stock;
          return { ...prev, data: { ...prev.data, unsold, stock: nextStock } };
        });
        toast(t("Code deleted"), "", { type: "success" });
        onChanged?.();
      },
    });

  const firstLoad = !data && !result.error;

  return (
    <div className="flex flex-col gap-6">
      <section aria-label={t("Stock")} className="grid grid-cols-3 gap-px overflow-hidden rounded-qp-control border border-qp-line bg-white/10">
        <StockTile
          label={t("AVAILABLE")}
          value={stock?.available}
          tone={stock && stock.available === 0 ? "text-red-400" : stock && stock.available <= 3 ? "text-amber-300" : "text-white"}
        />
        <StockTile label={t("RESERVED")} hint={t("In open checkouts")} value={stock?.reserved} />
        <StockTile label={t("SOLD")} value={stock?.sold} />
      </section>

      <form onSubmit={add} className="flex flex-col gap-3">
        <Field
          label={t("Add codes")}
          error={draftError}
          hint={t("One code per line, up to {max} at a time. Each buyer gets one code.", { max: MAX_PER_UPLOAD })}
        >
          {({ id, invalid }) => (
            <textarea
              id={id}
              data-autofocus
              aria-invalid={invalid}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder={t("One code per line")}
              rows={5}
              spellCheck={false}
              autoComplete="off"
              className={`${inputClass} qp-scroll min-h-28 resize-y font-mono text-xs leading-relaxed`}
            />
          )}
        </Field>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs font-medium text-white/50" aria-live="polite">
            {summary.join(" · ")}
          </p>
          <div className="flex shrink-0 items-center gap-2">
            <input
              ref={fileInput}
              type="file"
              accept=".txt,.csv,text/plain,text/csv"
              onChange={onFile}
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
            />
            <Button size="sm" variant="ghost" onClick={() => fileInput.current?.click()} disabled={adding}>
              <Icon name="upload" className="h-3.5 w-3.5" />
              {t("Import file")}
            </Button>
            <Button type="submit" size="sm" variant="primary" busy={adding} disabled={parsed.unique === 0 || tooMany}>
              {t("Add codes")}
            </Button>
          </div>
        </div>
      </form>

      <section aria-labelledby="unsold-heading" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 id="unsold-heading" className="flex items-center gap-2 text-sm font-semibold text-white">
            {t("Unsold codes")}
            {stock && <span className="rounded-md bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-white/50">{totalUnsold}</span>}
            {pending && data && <Spinner className="h-3 w-3 text-white/40" />}
          </h3>
          {data?.canSeeCodes !== false && (
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-white/60">
              <Switch size="sm" on={showAll} onChange={setShowAll} label={t("Show codes")} />
              {t("Show codes")}
            </label>
          )}
        </div>

        {result.error && (
          <Notice
            tone="danger"
            title={t("Could not load codes")}
            action={
              <Button size="sm" onClick={reload} busy={pending}>
                {t("Try again")}
              </Button>
            }
          >
            {t.api(result.error)}
          </Notice>
        )}

        {firstLoad ? (
          <LoadingState />
        ) : data ? (
          data.canSeeCodes === false ? (
            <p className="rounded-qp-control border border-dashed border-qp-line px-4 py-6 text-center text-sm font-medium text-white/50">
              {t.n(totalUnsold, "{count} code in stock.", "{count} codes in stock.")}{" "}
              {t("Only the server's owner can see unsold codes. You can still add more.")}
            </p>
          ) : data.unsold.length === 0 ? (
            <EmptyState title={t("No codes in stock")}>
              {t("Paste codes above. Buyers can't pay for this product while it has no codes.")}
            </EmptyState>
          ) : (
            <>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-white/30">
                  <Icon name="search" />
                </span>
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={t("Search codes")}
                  aria-label={t("Search unsold codes")}
                  className={`${inputClass} pl-9`}
                />
              </div>

              {visible.length === 0 ? (
                <p className="rounded-qp-control border border-dashed border-qp-line px-4 py-8 text-center text-sm font-medium text-white/40">
                  {t("No codes match \"{query}\".", { query: query.trim() })}
                </p>
              ) : (
                <ul className="divide-y divide-white/5 overflow-hidden rounded-qp-control border border-qp-line">
                  {visible.map((code) => {
                    const open = showAll || revealed.has(code.id);
                    return (
                      <li key={code.id} className="flex items-center gap-2 px-3 py-2 sm:px-4">
                        <span
                          className={`min-w-0 flex-1 break-all font-mono text-xs ${open ? "text-white" : "text-white/50"}`}
                          aria-label={open ? undefined : t("Hidden code")}
                        >
                          {open ? code.code : mask(code.code)}
                        </span>
                        {code.reserved && <Badge tone="warning">{t("code::Reserved")}</Badge>}
                        <div className="flex shrink-0 items-center">
                          {!showAll && (
                            <button
                              type="button"
                              onClick={() => toggleReveal(code.id)}
                              aria-pressed={open}
                              aria-label={open ? t("Hide code") : t("Show code")}
                              title={open ? t("Hide code") : t("Show code")}
                              className={iconButton}
                            >
                              <Icon name={open ? "eyeOff" : "eye"} />
                            </button>
                          )}
                          <CopyButton value={code.code} label={t("Copy code")} />
                          <span title={code.reserved ? t("A buyer is checking out with this code right now") : t("Delete code")}>
                            <button
                              type="button"
                              onClick={() => remove(code)}
                              disabled={code.reserved}
                              aria-label={
                                code.reserved ? t("Can't delete: a buyer is checking out with this code right now") : t("Delete code")
                              }
                              className={dangerIconButton}
                            >
                              <Icon name="trash" />
                            </button>
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              {(visible.length < shownTotal || !loadedAll) && (
                <p className="text-xs font-medium text-white/40">
                  {loadedAll
                    ? t("Showing {shown} of {total}.", { shown: visible.length, total: shownTotal })
                    : t("Showing {shown} of {total}. Search covers the oldest {count} codes.", { shown: visible.length, total: shownTotal, count: data.unsold.length })}
                </p>
              )}
            </>
          )
        ) : null}
      </section>

      {data && data.sold.length > 0 && (
        <section className="rounded-qp-control border border-qp-line">
          <button
            type="button"
            onClick={() => setSoldOpen((value) => !value)}
            aria-expanded={soldOpen}
            aria-controls="sold-codes"
            className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-qp-control px-4 py-3 text-left text-sm font-semibold text-white/80 outline-none transition-colors duration-200 hover:text-white focus-visible:ring-2 focus-visible:ring-qp-accent/50"
          >
            <span className="flex items-center gap-2">
              {t("Sold codes")}
              <span className="rounded-md bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-white/50">{stock?.sold ?? data.sold.length}</span>
            </span>
            <Icon
              name="chevron"
              className={`h-4 w-4 text-white/40 motion-safe:transition-transform motion-safe:duration-200 ${soldOpen ? "rotate-90" : ""}`}
            />
          </button>
          {soldOpen && (
            <div id="sold-codes" className="border-t border-white/5 px-4 pb-3">
              <ul className="divide-y divide-white/5">
                {data.sold.map((code) => (
                  <li key={code.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
                    <span className="min-w-0 break-all font-mono text-xs text-white/60">{code.code}</span>
                    <span className="text-xs font-medium text-white/35">{formatDate(code.soldAt, t)}</span>
                  </li>
                ))}
              </ul>
              {(stock?.sold ?? 0) > data.sold.length && (
                <p className="pt-2 text-xs font-medium text-white/35">{t("Showing the latest {count} sold codes.", { count: data.sold.length })}</p>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

export default function CodesManager({ product, onClose, onChanged }) {
  const t = useT();
  const [last, setLast] = useState(product);
  if (product && product !== last) setLast(product);
  const current = product ?? last;
  const close = onlyWhenTopmost(onClose);

  return (
    <Modal
      open={Boolean(product)}
      onClose={close}
      size="lg"
      title={current ? t("Codes for {name}", { name: current.name }) : t("Codes")}
      description={t("Each buyer gets one unique code from this list, sent by DM right after payment.")}
      footer={<Button onClick={onClose}>{t("Done")}</Button>}
    >
      {current && <CodesBody key={current.id} product={current} onChanged={onChanged} />}
    </Modal>
  );
}
