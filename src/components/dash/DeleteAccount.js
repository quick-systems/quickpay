"use client";

import { signIn, signOut } from "next-auth/react";
import { useState } from "react";

function blockerLines(blocker, quickshopUrl) {
  const items = Array.isArray(blocker?.items) ? blocker.items : [];
  switch (blocker?.code) {
    case "guild_payouts":
      return {
        title: "You receive payouts for a Discord server",
        hint: "Hand payouts over to another account, or ask the server owner to claim them.",
        links: items.map((item) => ({ href: `/dash/guilds/${encodeURIComponent(item.id)}`, label: item.name || item.id })),
      };
    case "shops":
      return {
        title: "You own a quickshop store",
        hint: "Delete the shop on quickshop first.",
        links: items.map((item) => ({ href: `${quickshopUrl}/app/shop/${encodeURIComponent(item.id)}/setup`, label: item.name || item.id })),
      };
    case "website_subscriptions":
      return {
        title: "A website still has an active subscription",
        hint: "Cancel the website subscription first.",
        links: items.map((item) => ({ href: `/dash/websites/${encodeURIComponent(item.id)}`, label: item.domain || item.id })),
      };
    case "pro_subscription":
      return {
        title: "Your Pro plan is still active",
        hint: "Cancel Pro with Manage plan above. You can delete the account once the subscription has ended.",
        links: [],
      };
    case "open_disputes":
      return {
        title: `${blocker.count ?? "Some"} sale(s) have an open Stripe dispute`,
        hint: "Wait until Stripe closes the dispute.",
        links: [{ href: "/dash/sales", label: "Open sales" }],
      };
    case "pending_withdrawals":
      return {
        title: `${blocker.count ?? "Some"} payout request(s) are still pending`,
        hint: "Wait until they are paid or rejected.",
        links: [{ href: "/dash/payouts", label: "Open payouts" }],
      };
    default:
      return { title: "Something still needs your attention", hint: "", links: [] };
  }
}

export default function DeleteAccount({ phrase, blockers: initialBlockers = [], quickshopUrl }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [reauth, setReauth] = useState(false);
  const [blockers, setBlockers] = useState(initialBlockers);

  const blocked = blockers.length > 0;
  const ready = !blocked && confirm === phrase && !busy;

  const reauthenticate = async () => {
    await signOut({ redirect: false });
    await signIn("discord", { callbackUrl: "/dash/account#delete-account" });
  };

  const remove = async () => {
    if (!ready) return;

    setBusy(true);
    setError(null);

    try {
      const res = await fetch("/api/account/deletion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm }),
      });
      const data = await res.json();

      if (data.reauth) {
        setReauth(true);
        setBusy(false);
        return;
      }
      if (Array.isArray(data.blockers)) setBlockers(data.blockers);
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
    <div id="delete-account" className="rounded-2xl border border-red-500/20 bg-[#0d0a12] p-8">
      <p className="font-mono text-[10px] tracking-[0.3em] text-red-400/70">DANGER ZONE</p>
      <h2 className="mt-3 text-lg font-bold text-white">Delete account</h2>
      <p className="mt-2 text-sm font-medium text-white/40">
        <span className="font-bold text-white/60">quickpay</span> and{" "}
        <span className="font-bold text-white/60">quickshop</span> share one account, so this closes both. This cannot be
        undone.
      </p>

      <div className="mt-4 space-y-3 text-sm font-medium text-white/40">
        <p>
          <span className="font-bold text-white/60">Deleted now:</span> your Discord sign-in link and its tokens, every
          signed-in session on quickpay and quickshop, plugin API keys, your memberships in other people&apos;s shops,
          shop invites sent to you, your pending notices, and your name, email, avatar and Discord username. Website
          webhooks and redirect addresses are cleared and your checkout buttons stop selling.
        </p>
        <p>
          <span className="font-bold text-white/60">Kept, without your name or email:</span> sales, orders, refunds,
          disputes, payout handover history and withdrawals, with their amounts, dates and buyer details, because
          accounting, tax and chargeback rules require them. They stay linked to an anonymous account number, together
          with your Stripe connected account and Stripe customer ids so late refunds and disputes still work. Your
          Stripe account itself is not deleted, manage it at Stripe.
        </p>
        <p>
          Signing in later with the same Discord account creates a new, empty account. We revoke the Discord
          authorization when we can, you can also remove quickpay and quickshop under Discord Settings, Authorized Apps.
        </p>
      </div>

      {blocked && (
        <div className="mt-6 rounded-xl border border-amber-400/30 bg-amber-400/10 p-4">
          <p className="text-sm font-bold text-amber-200">Before you can delete your account</p>
          <ul className="mt-3 space-y-3">
            {blockers.map((blocker, index) => {
              const line = blockerLines(blocker, quickshopUrl);
              return (
                <li key={`${blocker.code}-${index}`} className="text-sm font-medium text-amber-100/80">
                  <p className="font-bold text-amber-100">{line.title}</p>
                  {line.hint && <p className="mt-1">{line.hint}</p>}
                  {line.links.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                      {line.links.map((link) => (
                        <a key={link.href} href={link.href} className="underline decoration-amber-200/40 hover:text-white">
                          {link.label}
                        </a>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {reauth && (
        <div className="mt-6 rounded-xl border border-[#b66dff]/30 bg-[#b66dff]/10 p-4">
          <p className="text-sm font-medium text-[#d9bbff]">
            For your safety, sign in with Discord again and delete within 10 minutes.
          </p>
          <button
            onClick={reauthenticate}
            className="mt-3 cursor-pointer rounded-xl bg-[#611aa8] px-5 py-2.5 text-sm font-bold text-white duration-200 hover:bg-[#7a2bcc]"
          >
            Sign in again
          </button>
        </div>
      )}

      {!open ? (
        <button
          onClick={() => setOpen(true)}
          disabled={blocked}
          className="mt-6 cursor-pointer rounded-xl border border-red-500/30 bg-red-500/10 px-5 py-2.5 text-sm font-bold text-red-400 transition-colors duration-200 hover:border-red-500/60 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Delete my account
        </button>
      ) : (
        <div className="mt-6">
          <label htmlFor="confirm" className="text-sm font-medium text-white/50">
            Type <span className="font-mono font-bold text-white">{phrase}</span> to confirm.
          </label>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row">
            <input
              id="confirm"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              autoComplete="off"
              className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-medium text-white outline-none transition-colors duration-200 placeholder:text-white/25 focus:border-red-500/40 sm:max-w-xs"
              placeholder={phrase}
            />
            <button
              onClick={remove}
              disabled={!ready}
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
