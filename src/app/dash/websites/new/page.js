"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

export default function NewWebsitePage() {
  const router = useRouter();
  const [domain, setDomain] = useState("");
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;

    setSaving(true);
    setError(null);

    try {
      const response = await fetch("/api/websites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domain }),
      });
      const data = await response.json();

      if (data.error) {
        setError(data.message);
        setSaving(false);
        return;
      }

      router.push(`/dash/websites/${data.website.id}`);
    } catch {
      setError("Could not add the website. Please try again.");
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-lg">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">WEBSITES</p>
          <h1 className="mt-3 text-3xl font-black text-white">Add a website</h1>
        </div>
        <Link
          href="/dash/websites"
          className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm font-bold text-white/80 duration-200 hover:border-[#b66dff]/40 hover:text-white"
        >
          Back
        </Link>
      </div>

      <form onSubmit={submit} className="mt-8 rounded-2xl border border-white/10 bg-[#0d0a12] p-8">
        <label htmlFor="domain" className="text-sm font-bold text-white">
          Website URL
        </label>
        <input
          id="domain"
          value={domain}
          onChange={(event) => setDomain(event.target.value)}
          placeholder="https://shop.example.com"
          autoComplete="off"
          className="mt-3 w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm font-medium text-white outline-none duration-200 placeholder:text-white/25 focus:border-[#b66dff]/40"
        />
        <p className="mt-2 text-xs font-medium text-white/30">
          Include the protocol and port if any, e.g. <span className="font-mono text-white/50">https://shop.example.com</span> or
          <span className="font-mono text-white/50"> http://localhost:3000</span>. Buyers are only ever returned to this exact origin.
        </p>

        {error && (
          <p className="mt-5 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-400">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={saving}
          className="mt-8 w-full cursor-pointer rounded-xl bg-[#611aa8] px-4 py-3 text-sm font-bold text-white duration-200 hover:bg-[#7a2bcc] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving ? "Adding..." : "Add website"}
        </button>
      </form>
    </div>
  );
}
