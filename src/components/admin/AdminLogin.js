"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function AdminLogin() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;

    setBusy(true);
    setError("");

    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(
          res.status === 429
            ? "Too many attempts. Wait a minute."
            : data.message || "Incorrect password",
        );
        setPassword("");
        return;
      }

      router.refresh();
    } catch {
      setError("Could not reach the server");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-6">
      <form
        onSubmit={submit}
        className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#0d0a12] p-8"
      >
        <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">QUICKPAY</p>
        <h1 className="mt-4 text-2xl font-black text-white">Admin</h1>
        <p className="mt-2 text-sm font-medium text-white/40">
          Enter the admin password to continue.
        </p>

        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoFocus
          autoComplete="current-password"
          placeholder="Password"
          className="mt-6 w-full rounded-xl border border-white/10 bg-black/40 px-4 py-3 text-sm text-white outline-none transition-colors duration-200 placeholder:text-white/25 focus:border-[#b66dff]/50"
        />

        {error ? <p className="mt-3 text-sm font-medium text-[#ed4245]">{error}</p> : null}

        <button
          type="submit"
          disabled={busy || !password}
          className="mt-5 w-full rounded-xl bg-[#611aa8] px-6 py-3 text-sm font-bold text-white transition-colors duration-200 hover:bg-[#7a2bcc] disabled:cursor-not-allowed disabled:opacity-40"
        >
          {busy ? "Checking…" : "Sign in"}
        </button>
        <p className="mt-6 text-xs font-medium text-white/30">
          Managing themes? Theme admins sign in with Discord in the{" "}
          <a href="/admin/themes" className="font-semibold text-white/60 underline-offset-2 hover:underline">
            Themes section
          </a>
          ; the password does not grant it.
        </p>
      </form>
    </div>
  );
}
