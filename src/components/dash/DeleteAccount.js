"use client";

import { signIn, signOut } from "next-auth/react";
import { useState } from "react";

import { Button, inputClass } from "@/components/ui/controls";
import { surfaceClass, textLinkClass } from "@/components/ui/styles";
import { useT } from "@/components/i18n/I18nProvider";

function blockerLines(blocker, quickshopUrl, t) {
  const items = Array.isArray(blocker?.items) ? blocker.items : [];
  const count = blocker?.count;
  switch (blocker?.code) {
    case "guild_payouts":
      return {
        title: t("You receive payouts for a Discord server"),
        hint: t("Hand payouts over to another account, or ask the server owner to claim them."),
        links: items.map((item) => ({ href: `/dash/guilds/${encodeURIComponent(item.id)}`, label: item.name || item.id })),
      };
    case "shops":
      return {
        title: t("You own a quickshop store"),
        hint: t("Delete the shop on quickshop first."),
        links: items.map((item) => ({ href: `${quickshopUrl}/app/shop/${encodeURIComponent(item.id)}/setup`, label: item.name || item.id })),
      };
    case "website_subscriptions":
      return {
        title: t("A website still has an active subscription"),
        hint: t("Cancel the website subscription first."),
        links: items.map((item) => ({ href: `/dash/websites/${encodeURIComponent(item.id)}`, label: item.domain || item.id })),
      };
    case "pro_subscription":
      return {
        title: t("Your paid plan is still active"),
        hint: t("Cancel it with Manage plan above. You can delete the account once the subscription has ended."),
        links: [],
      };
    case "open_disputes":
      return {
        title:
          count == null
            ? t("Some sale(s) have an open Stripe dispute")
            : t.n(count, "{count} sale(s) have an open Stripe dispute", "{count} sale(s) have an open Stripe dispute"),
        hint: t("Wait until Stripe closes the dispute."),
        links: [{ href: "/dash/sales", label: t("Open sales") }],
      };
    case "role_subscriptions":
      return {
        title:
          count == null
            ? t("Some member(s) still pay you for a role subscription")
            : t.n(count, "{count} member(s) still pay you for a role subscription", "{count} member(s) still pay you for a role subscription"),
        hint: t("Stripe keeps charging them until the subscriptions end. Cancel them now in each server's Subscriptions tab, or at the period end and come back once they have ended."),
        links: items.map((item) => ({ href: `/dash/guilds/${encodeURIComponent(item.id)}?tab=subscriptions`, label: `${item.name || item.id} (${item.count})` })),
      };
    case "pending_withdrawals":
      return {
        title:
          count == null
            ? t("Some payout request(s) are still pending")
            : t.n(count, "{count} payout request(s) are still pending", "{count} payout request(s) are still pending"),
        hint: t("Wait until they are paid or rejected."),
        links: [{ href: "/dash/payouts", label: t("Open payouts") }],
      };
    default:
      return { title: t("Something still needs your attention"), hint: "", links: [] };
  }
}

function warningText(warning, t) {
  if (warning?.code === "buyer_subscriptions") {
    return t.n(
      warning.count,
      "You pay for {count} role subscription(s) in Discord servers. Deleting your account does not cancel them: they keep renewing with the seller until you cancel them with /subscriptions in each server.",
      "You pay for {count} role subscription(s) in Discord servers. Deleting your account does not cancel them: they keep renewing with the seller until you cancel them with /subscriptions in each server."
    );
  }
  return null;
}

export default function DeleteAccount({ phrase, blockers: initialBlockers = [], warnings = [], quickshopUrl }) {
  const t = useT();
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
        setError(t.api(data.message, "Could not delete your account. Please try again."));
        setBusy(false);
        return;
      }

      await signOut({ callbackUrl: "/" });
    } catch {
      setError(t("Could not delete your account. Please try again."));
      setBusy(false);
    }
  };

  return (
    <section id="delete-account" aria-labelledby="delete-account-title" className={`rounded-qp-panel border border-red-500/25 ${surfaceClass} p-5 sm:p-8`}>
      <p className="qp-label text-red-300/75">{t("DANGER ZONE")}</p>
      <h2 id="delete-account-title" className="mt-3 text-lg font-semibold text-white">{t("Delete account")}</h2>
      <p className="mt-2 text-sm font-medium text-white/50">
        {t("{quickpay} and {quickshop} share one account, so this closes both. This cannot be undone.", {
          quickpay: <span className="font-semibold text-white/60">quickpay</span>,
          quickshop: <span className="font-semibold text-white/60">quickshop</span>,
        })}
      </p>

      <div className="mt-4 space-y-3 text-sm font-medium text-white/40">
        <p>
          {t("{label} your Discord sign-in link and its tokens, every signed-in session on quickpay and quickshop, plugin API keys, your memberships in other people's shops, shop invites sent to you, your pending notices, and your name, email, avatar and Discord username. Website names, webhooks and redirect addresses are cleared and your checkout buttons stop selling.", {
            label: <span className="font-semibold text-white/60">{t("Deleted now:")}</span>,
          })}
        </p>
        <p>
          {t("{label} sales, orders, refunds, disputes, payout handover history and withdrawals, with their amounts, dates and buyer details, because accounting, tax and chargeback rules require them. They stay linked to an anonymous account number, together with your Stripe connected account and Stripe customer ids so late refunds and disputes still work. Your Stripe account itself is not deleted, manage it at Stripe.", {
            label: <span className="font-semibold text-white/60">{t("Kept, without your name or email:")}</span>,
          })}
        </p>
        <p>
          {t("Signing in later with the same Discord account creates a new, empty account. We revoke the Discord authorization when we can, you can also remove quickpay and quickshop under Discord Settings, Authorized Apps.")}
        </p>
      </div>

      {blocked && (
        <div className="mt-6 rounded-qp-control border border-amber-400/30 bg-amber-400/[0.06] p-4">
          <p className="text-sm font-semibold text-amber-300">{t("Before you can delete your account")}</p>
          <ul className="mt-3 space-y-3">
            {blockers.map((blocker, index) => {
              const line = blockerLines(blocker, quickshopUrl, t);
              return (
                <li key={`${blocker.code}-${index}`} className="text-sm font-medium text-white/55">
                  <p className="font-semibold text-white">{line.title}</p>
                  {line.hint && <p className="mt-1">{line.hint}</p>}
                  {line.links.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                      {line.links.map((link) => (
                        <a key={link.href} href={link.href} className={textLinkClass}>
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

      {warnings.map((warning) => warningText(warning, t)).filter(Boolean).map((text) => (
        <p key={text} className="mt-6 rounded-qp-control border border-qp-line bg-white/[0.04] p-4 text-sm font-medium text-white/60">
          {text}
        </p>
      ))}

      {reauth && (
        <div className="mt-6 rounded-qp-control border border-qp-accent/35 bg-qp-accent-strong/[0.08] p-4">
          <p className="text-sm font-medium text-white/70">
            {t("For your safety, sign in with Discord again and delete within 10 minutes.")}
          </p>
          <Button variant="primary" className="mt-3" onClick={reauthenticate}>
            {t("Sign in again")}
          </Button>
        </div>
      )}

      {!open ? (
        <Button variant="dangerGhost" className="mt-6" onClick={() => setOpen(true)} disabled={blocked}>
          {t("Delete my account")}
        </Button>
      ) : (
        <div className="qp-dash-enter mt-6">
          <label htmlFor="confirm" className="text-sm font-medium text-white/55">
            {t("Type {phrase} to confirm.", { phrase: <span className="font-mono font-semibold text-white">{phrase}</span> })}
          </label>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row">
            <input
              id="confirm"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "confirm-error" : undefined}
              className={`${inputClass} focus:border-red-500/50 sm:max-w-xs`}
              placeholder={phrase}
            />
            <Button variant="danger" onClick={remove} disabled={!ready} busy={busy} className="shrink-0">
              {busy ? t("Deleting") : t("Delete forever")}
            </Button>
            <Button
              className="shrink-0"
              onClick={() => {
                setOpen(false);
                setConfirm("");
                setError(null);
              }}
            >
              {t("Cancel")}
            </Button>
          </div>
          {error && (
            <p id="confirm-error" role="alert" className="mt-3 text-sm font-medium text-red-400">
              {error}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
