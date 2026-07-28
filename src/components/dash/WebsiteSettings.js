"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ToastContext";

const INPUT =
  "w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm font-medium text-white outline-none duration-200 placeholder:text-white/25 focus:border-[#b66dff]/40";

/** Edit the website's origin (protocol + host + port). */
export default function WebsiteSettings({ websiteId, initialDomain }) {
  const router = useRouter();
  const { toast } = useToast();
  const [domain, setDomain] = useState(initialDomain);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch(`/api/websites/${websiteId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domain }),
      });
      const data = await res.json();
      if (data.error) {
        toast("Couldn't save", data.message || "Please try again.", { type: "error" });
      } else {
        setDomain(data.website.domain);
        toast("Saved", "Buyers now return to this origin.", { type: "success" });
        router.refresh();
      }
    } catch {
      toast("Couldn't save", "Please try again.", { type: "error" });
    }
    setSaving(false);
  };

  return (
    <div className="rounded-2xl border border-white/10 bg-[#0d0a12] p-8">
      <p className="font-mono text-[10px] tracking-[0.3em] text-white/30">WEBSITE URL</p>
      <label htmlFor="origin" className="mt-3 block text-sm font-bold text-white">
        Where you sell from
      </label>
      <div className="mt-3 flex flex-col gap-3 sm:flex-row">
        <input
          id="origin"
          value={domain}
          onChange={(e) => setDomain(e.target.value)}
          placeholder="https://shop.example.com"
          autoComplete="off"
          className={`${INPUT} sm:flex-1`}
        />
        <button
          onClick={save}
          disabled={saving}
          className="shrink-0 rounded-xl bg-[#611aa8] px-6 py-3 text-sm font-bold text-white duration-200 hover:bg-[#7a2bcc] disabled:opacity-50"
        >
          {saving ? "Saving..." : "Save"}
        </button>
      </div>
      <p className="mt-2 text-xs font-medium text-white/30">
        Include protocol and port, e.g. <span className="font-mono text-white/50">http://localhost:3000</span>. Buyers are only ever returned to this exact origin.
      </p>
    </div>
  );
}
