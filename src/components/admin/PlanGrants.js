"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import AdminTable from "@/components/admin/AdminTable";
import { usePopup } from "@/components/PopupContext";
import { useToast } from "@/components/ToastContext";
import Modal from "@/components/ui/Modal";
import { Badge, Button, Field } from "@/components/ui/controls";
import { buttonClass, inputClass, labelClass, panelClass, segmentClass, segmentGroupClass } from "@/components/ui/styles";
import { formatPlanDate, isPaidPlan, planLabel, planName } from "@/lib/plans";

const NOTE_MAX = 200;
const GRANTABLE = ["PRO", "NETWORK"];

const dayInput = (iso) => (iso ? new Date(iso).toISOString().slice(0, 10) : "");
const today = () => new Date().toISOString().slice(0, 10);
const who = (seller) => seller.name || seller.discordUsername || seller.email || seller.id;

async function send(method, body) {
  const res = await fetch("/api/admin/plan-grants", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({ error: true }));
  if (!res.ok || data.error) throw new Error(data.message || "The change could not be saved.");
  return data.seller;
}

function SellerCell({ seller }) {
  return (
    <>
      <span className="font-semibold text-white">{seller.name || "Unnamed"}</span>
      <span className="ml-2 text-xs text-white/45">{seller.email}</span>
    </>
  );
}

function PlanNow({ seller }) {
  return (
    <Badge tone={isPaidPlan(seller.plan) ? "accent" : "neutral"}>{planLabel(seller)}</Badge>
  );
}

function GrantEditor({ seller, onClose, onSaved }) {
  const [plan, setPlan] = useState(seller?.grant?.plan ?? "NETWORK");
  const [until, setUntil] = useState(dayInput(seller?.grant?.until));
  const [note, setNote] = useState(seller?.grant?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const save = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const saved = await send("POST", { userId: seller.id, plan: plan.toLowerCase(), until: until || null, note });
      onSaved(saved, seller.grant ? "Grant changed" : "Plan granted");
    } catch (failure) {
      setError(failure.message);
      setBusy(false);
    }
  };

  const paysFor = seller.hasSubscription && isPaidPlan(seller.subscribed) ? `pays for ${planName(seller.subscribed)} through Stripe` : "has no paid subscription";

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      size="sm"
      title={seller.grant ? "Change the grant" : "Grant a plan"}
      description={`${who(seller)} ${paysFor}. They get the higher of that and the grant.`}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save} busy={busy} disabled={!note.trim()}>
            {busy ? "Saving..." : seller.grant ? "Save grant" : `Grant ${planName(plan)}`}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div>
          <p className={`mb-1.5 ${labelClass}`}>PLAN</p>
          <div role="radiogroup" aria-label="Plan" className={segmentGroupClass}>
            {GRANTABLE.map((id) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={plan === id}
                onClick={() => setPlan(id)}
                className={`${segmentClass(plan === id)} flex-1`}
              >
                {planName(id)}
              </button>
            ))}
          </div>
        </div>
        <Field label="Last day" optional hint={until ? `Ends after ${formatPlanDate(`${until}T23:59:59.999Z`)}, UTC.` : "Empty means no end date."}>
          {({ id, describedBy }) => (
            <div className="flex gap-2">
              <input
                id={id}
                type="date"
                min={today()}
                value={until}
                onChange={(event) => setUntil(event.target.value)}
                aria-describedby={describedBy}
                className={`${inputClass} [color-scheme:dark]`}
              />
              {until && (
                <Button onClick={() => setUntil("")} disabled={busy}>
                  Clear
                </Button>
              )}
            </div>
          )}
        </Field>
        <Field label="Note" counter={`${note.length}/${NOTE_MAX}`} hint="Why they have it. It goes to the audit log, and the seller sees it in their data export.">
          {({ id, describedBy }) => (
            <input
              id={id}
              value={note}
              maxLength={NOTE_MAX}
              onChange={(event) => setNote(event.target.value)}
              aria-describedby={describedBy}
              placeholder="Partner deal, support credit..."
              className={inputClass}
            />
          )}
        </Field>
        {error ? (
          <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-300">
            {error}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

function SellerSearch({ onPick, version }) {
  const [query, setQuery] = useState("");
  const [state, setState] = useState({ query: "", sellers: [], error: "" });

  useEffect(() => {
    const text = query.trim();
    if (text.length < 2) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/admin/plan-grants?q=${encodeURIComponent(text)}`, { signal: controller.signal });
        const data = await res.json().catch(() => ({ error: true }));
        if (!res.ok || data.error) setState({ query: text, sellers: [], error: data.message || "The search failed." });
        else setState({ query: text, sellers: data.sellers, error: "" });
      } catch (failure) {
        if (failure?.name !== "AbortError") setState({ query: text, sellers: [], error: "Could not reach quickpay. Check your connection." });
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, version]);

  const text = query.trim();
  const settled = text.length >= 2 && state.query === text;

  return (
    <div className={`${panelClass} p-5`}>
      <Field label="Find a seller" hint="Name, email, Discord name or user id.">
        {({ id, describedBy }) => (
          <input
            id={id}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-describedby={describedBy}
            placeholder="Search sellers"
            autoComplete="off"
            className={inputClass}
          />
        )}
      </Field>
      {settled && state.error ? (
        <p role="alert" className="mt-3 text-xs font-medium text-red-400">
          {state.error}
        </p>
      ) : settled && !state.sellers.length ? (
        <p className="mt-3 text-sm font-medium text-white/45">No seller matches that.</p>
      ) : settled ? (
        <ul className="mt-3 divide-y divide-white/5" aria-label="Sellers found">
          {state.sellers.map((seller) => (
            <li key={seller.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">{who(seller)}</p>
                <p className="truncate font-mono text-[11px] text-white/40">
                  {seller.email} · {seller.id}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <PlanNow seller={seller} />
                <Button size="sm" variant={seller.grant ? "secondary" : "primary"} onClick={() => onPick(seller)}>
                  {seller.grant ? "Change grant" : "Grant a plan"}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export default function PlanGrants({ grants, signedIn }) {
  const router = useRouter();
  const { toast } = useToast();
  const { confirm } = usePopup();
  const [editing, setEditing] = useState(null);
  const [version, setVersion] = useState(0);

  const saved = (seller, title) => {
    setEditing(null);
    setVersion((value) => value + 1);
    toast(title, seller.grant ? `${who(seller)} now has ${planName(seller.plan)}.` : `${who(seller)} is back on ${planName(seller.plan)}.`, { type: "success" });
    router.refresh();
  };

  const revoke = (seller) =>
    confirm({
      title: "Revoke the grant?",
      description: seller.grant.active
        ? `${who(seller)} loses ${planName(seller.grant.plan)} now and goes back to ${planName(seller.subscribed)}${
            seller.hasSubscription && isPaidPlan(seller.subscribed) ? ", which they pay for" : ""
          }.`
        : `The ended ${planName(seller.grant.plan)} grant is cleared from ${who(seller)}. Their plan stays ${planName(seller.plan)}.`,
      confirmText: "Revoke",
      cancelText: "Keep it",
      destructive: true,
      onConfirm: async () => saved(await send("DELETE", { userId: seller.id }), "Grant revoked"),
    });

  return (
    <div className="flex flex-col gap-4">
      {signedIn ? (
        <SellerSearch onPick={setEditing} version={version} />
      ) : (
        <div className={`${panelClass} p-5 sm:p-6`}>
          <p className="text-sm font-bold text-white">Sign in with your own quickpay account to change grants.</p>
          <p className="mt-1 text-sm font-medium text-white/50">Every change is written to the admin audit log under that account.</p>
          <a href="/auth?callbackUrl=/admin" className={`mt-4 ${buttonClass("primary")}`}>
            Sign in
          </a>
        </div>
      )}

      {grants.length ? (
        <AdminTable minWidth="min-w-[860px]" head={["SELLER", "GRANT", "LAST DAY", "NOTE", "PAYS FOR", ""]}>
          {grants.map((seller) => (
            <tr key={seller.id}>
              <td className="px-5 py-3">
                <SellerCell seller={seller} />
              </td>
              <td className="px-5 py-3">
                <span className="flex items-center gap-2">
                  <Badge tone={seller.grant.active ? "accent" : "neutral"}>{planName(seller.grant.plan)}</Badge>
                  {!seller.grant.active && <Badge tone="warning">Ended</Badge>}
                </span>
              </td>
              <td className="px-5 py-3 text-xs text-white/60">{seller.grant.until ? formatPlanDate(seller.grant.until) : "No end date"}</td>
              <td className="max-w-[240px] truncate px-5 py-3 text-xs text-white/60" title={seller.grant.note ?? ""}>
                {seller.grant.note}
              </td>
              <td className="px-5 py-3 text-xs text-white/60">{seller.hasSubscription && isPaidPlan(seller.subscribed) ? planName(seller.subscribed) : "Nothing"}</td>
              <td className="px-5 py-3">
                {signedIn && (
                  <span className="flex justify-end gap-2">
                    <Button size="sm" onClick={() => setEditing(seller)}>
                      Change
                    </Button>
                    <Button size="sm" variant="dangerGhost" onClick={() => revoke(seller)}>
                      Revoke
                    </Button>
                  </span>
                )}
              </td>
            </tr>
          ))}
        </AdminTable>
      ) : (
        <p className="text-sm font-medium text-white/45">No seller has a granted plan.</p>
      )}

      {editing && <GrantEditor key={editing.id} seller={editing} onClose={() => setEditing(null)} onSaved={saved} />}
    </div>
  );
}
