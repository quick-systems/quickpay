"use client";

import { useEffect } from "react";

export default function DashError({ error, reset }) {
  useEffect(() => {
    console.error("dashboard error:", error);
  }, [error]);

  return (
    <div className="rounded-2xl border border-white/10 bg-[#0d0a12] p-10 text-center">
      <h1 className="text-lg font-bold text-white">This page could not load</h1>
      <button
        onClick={reset}
        className="mt-6 cursor-pointer rounded-xl bg-[#611aa8] px-5 py-2.5 text-sm font-bold text-white duration-200 hover:bg-[#7a2bcc]"
      >
        Try again
      </button>
    </div>
  );
}
