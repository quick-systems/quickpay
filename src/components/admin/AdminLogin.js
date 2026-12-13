"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button, inputClass } from "@/components/ui/controls";
import { panelClass } from "@/components/ui/styles";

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
    <div className="qp-dash flex min-h-screen items-center justify-center px-4 sm:px-6">
      <form onSubmit={submit} className={`rise w-full max-w-sm ${panelClass} p-8`}>
        <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">QUICKPAY</p>
        <h1 className="mt-4 text-2xl font-black text-white">Admin</h1>
        <p className="mt-2 text-sm font-medium text-white/50">
          Enter the admin password to continue.
        </p>

        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoFocus
          autoComplete="current-password"
          placeholder="Password"
          aria-label="Admin password"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "admin-login-error" : undefined}
          className={`mt-6 ${inputClass}`}
        />

        {error ? (
          <p id="admin-login-error" role="alert" className="mt-2 text-xs font-medium text-red-400">
            {error}
          </p>
        ) : null}

        <Button type="submit" variant="primary" size="lg" busy={busy} disabled={!password} className="mt-5 w-full">
          {busy ? "Checking..." : "Sign in"}
        </Button>
      </form>
    </div>
  );
}
