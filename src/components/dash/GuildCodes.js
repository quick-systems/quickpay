"use client";

import { useEffect, useState } from "react";
import { usePopup } from "@/components/PopupContext";
import { useToast } from "@/components/ToastContext";
import { RowSkeleton } from "@/components/Skeleton";
import { escapeHtml } from "@/lib/utils";

/** Manage a guild's discount codes: create, list and delete. */
export default function GuildCodes({ guildId }) {
  const { showPopup } = usePopup();
  const { toast } = useToast();

  const [codes, setCodes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [code, setCode] = useState("");
  const [percentOff, setPercentOff] = useState("");
  const [maxUses, setMaxUses] = useState("");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`/api/guilds/${guildId}/codes`)
      .then((r) => r.json())
      .then((d) => {
        if (active && !d.error && Array.isArray(d.codes)) setCodes(d.codes);
      })
      .catch(() => {})
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [guildId]);

  const create = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/guilds/${guildId}/codes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, percentOff, maxUses }),
      });
      const data = await res.json();
      if (data.error) {
        setError(data.message);
      } else {
        setCodes((prev) => [data.code, ...prev]);
        setCode("");
        setPercentOff("");
        setMaxUses("");
        toast("Code created", `${data.code.code} gives ${data.code.percentOff}% off.`, { type: "success" });
      }
    } catch {
      setError("Could not create the code.");
    }
    setBusy(false);
  };

  const remove = (id, label) => {
    const doDelete = async () => {
      try {
        const res = await fetch(`/api/codes/${id}`, { method: "DELETE" });
        const data = await res.json().catch(() => ({}));
        if (data.error) {
          toast("Couldn't delete code", "", { type: "error" });
        } else {
          setCodes((prev) => prev.filter((c) => c.id !== id));
          toast("Code deleted", `${label} no longer works.`);
        }
      } catch {
        toast("Couldn't delete code", "", { type: "error" });
      }
    };

    showPopup(
      "Delete this code?",
      `<b>${escapeHtml(label)}</b> will stop working at checkout right away. This cannot be undone.`,
      null,
      null,
      doDelete,
      "Delete code",
      "Keep it",
      true
    );
  };

  const inputClass =
    "w-full rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-medium text-white outline-none duration-200 placeholder:text-white/25 focus:border-[#b66dff]/40";

  return (
    <div className="min-w-0 rounded-2xl border border-white/10 bg-[#0d0a12] p-8">
      <h2 className="text-xl font-bold text-white">Discount codes</h2>
      <p className="mt-2 text-sm font-medium text-white/50">
        Percentage-off codes buyers can enter with <span className="font-mono text-white/70">/buy code:</span> in this server.
      </p>

      <form onSubmit={create} className="mt-6 flex flex-col gap-3 sm:flex-row">
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="SUMMER20"
          className={`${inputClass} font-mono sm:flex-1`}
        />
        <input
          value={percentOff}
          onChange={(e) => setPercentOff(e.target.value)}
          placeholder="% off"
          inputMode="numeric"
          className={`${inputClass} sm:w-24`}
        />
        <input
          value={maxUses}
          onChange={(e) => setMaxUses(e.target.value)}
          placeholder="Max uses (optional)"
          inputMode="numeric"
          className={`${inputClass} sm:w-44`}
        />
        <button
          type="submit"
          disabled={busy}
          className="shrink-0 cursor-pointer rounded-xl bg-[#611aa8] px-5 py-2.5 text-sm font-bold text-white duration-200 hover:bg-[#7a2bcc] disabled:cursor-not-allowed disabled:opacity-50"
        >
          Add
        </button>
      </form>

      {error && (
        <p className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-400">
          {error}
        </p>
      )}

      <div className="mt-6 grid gap-2">
        {loading ? (
          <>
            <RowSkeleton />
            <RowSkeleton />
          </>
        ) : codes.length === 0 ? (
          <p className="rounded-xl border border-dashed border-white/10 px-4 py-10 text-center text-sm font-medium text-white/30">
            No discount codes yet.
          </p>
        ) : (
          codes.map((c) => (
            <div
              key={c.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/5 p-4"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-mono font-bold text-white">{c.code}</p>
                <p className="mt-1 truncate text-xs font-medium text-white/30">
                  {c.usedCount} used{c.maxUses ? ` / ${c.maxUses}` : ""}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="rounded-full border border-[#b66dff]/40 px-3 py-1 text-sm font-bold text-[#b66dff]">
                  -{c.percentOff}%
                </span>
                <button
                  onClick={() => remove(c.id, c.code)}
                  className="cursor-pointer rounded-lg border border-white/10 px-3 py-1.5 text-xs font-bold text-white/40 duration-200 hover:border-red-500/40 hover:text-red-400"
                >
                  Delete
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
