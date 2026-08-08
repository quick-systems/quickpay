"use client";

import { signOut } from "next-auth/react";
import { useState } from "react";

/**
 * Deletes the quickpay account. Kept behind a typed confirmation so it cannot
 * happen by a stray click, matching how the API guards the same action.
 */
export default function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const remove = async () => {
    if (confirm !== "DELETE" || busy) return;

    setBusy(true);
    setError(null);

    try {
      const res = await fetch("/api/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm }),
      });
      const data = await res.json();

      if (data.error) {
        setError(data.message);
        setBusy(false);
        return;
      }

      await signOut({ callbackUrl: "/" });
    } catch {
      setError("Could not delete your account. Please try again.");
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl border border-red-500/20 bg-[#0d0a12] p-8">
      <p className="font-mono text-[10px] tracking-[0.3em] text-red-400/70">DANGER ZONE</p>
      <h2 className="mt-3 text-lg font-bold text-white">Delete account</h2>
      {/* quickpay and quickshop are one account on one user record, so this
          button reaches further than its own product. Say so before the click,
          not after. */}
      <p className="mt-2 text-sm font-medium text-white/40">
        This deletes your <span className="font-bold text-white/60">quickpay</span> and{" "}
        <span className="font-bold text-white/60">quickshop</span> accounts together: your websites, checkout buttons
        and sales history here, and your shops, products and orders on quickshop. Your Stripe account is unlinked but
        not deleted. This cannot be undone.
      </p>

      {!open ? (
        <button
          onClick={() => setOpen(true)}
          className="mt-6 cursor-pointer rounded-xl border border-red-500/30 bg-red-500/10 px-5 py-2.5 text-sm font-bold text-red-400 transition-colors duration-200 hover:border-red-500/60 hover:text-red-300"
        >
          Delete my account
        </button>
      ) : (
        <div className="mt-6">
          <label htmlFor="confirm" className="text-sm font-medium text-white/50">
            Type <span className="font-mono font-bold text-white">DELETE</span> to confirm.
          </label>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row">
            <input
              id="confirm"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              autoComplete="off"
              className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-medium text-white outline-none transition-colors duration-200 placeholder:text-white/25 focus:border-red-500/40 sm:max-w-xs"
              placeholder="DELETE"
            />
            <button
              onClick={remove}
              disabled={confirm !== "DELETE" || busy}
              className="shrink-0 cursor-pointer rounded-xl bg-red-600 px-5 py-2.5 text-sm font-bold text-white transition-colors duration-200 hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busy ? "Deleting..." : "Delete forever"}
            </button>
            <button
              onClick={() => { setOpen(false); setConfirm(""); setError(null); }}
              className="shrink-0 cursor-pointer rounded-xl border border-white/10 bg-white/5 px-5 py-2.5 text-sm font-bold text-white/70 transition-colors duration-200 hover:text-white"
            >
              Cancel
            </button>
          </div>
          {error && <p className="mt-3 text-sm font-medium text-red-400">{error}</p>}
        </div>
      )}
    </div>
  );
}
