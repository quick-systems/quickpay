export const metadata = { title: "Payment - quickpay" };

export default async function PaidPage({ searchParams }) {
  const params = (await searchParams) || {};
  const canceled = params.canceled === "1";

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0a0710] px-6">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0d0a12] p-10 text-center">
        <span
          className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full text-3xl font-black ${
            canceled ? "bg-white/10 text-white/50" : "bg-[#b66dff]/15 text-[#b66dff]"
          }`}
          aria-hidden="true"
        >
          {canceled ? "×" : "✓"}
        </span>

        <h1 className="mt-6 text-2xl font-black text-white">
          {canceled ? "Payment canceled" : "Payment complete"}
        </h1>

        <p className="mt-3 text-sm font-medium leading-relaxed text-white/50">
          {canceled
            ? "No charge was made. You can head back to Discord and try again whenever you like."
            : "Thanks! Your purchase is being delivered in Discord right now - check your DMs from the bot. You can close this tab."}
        </p>

        <p className="mt-8 font-mono text-[10px] tracking-[0.3em] text-white/25">POWERED BY QUICKPAY</p>
      </div>
    </div>
  );
}
