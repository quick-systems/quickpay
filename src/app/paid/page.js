export const metadata = { title: "Payment - quickpay" };

/** The three ways a buyer lands here, in the order they are checked. */
const STATES = {
  expired: {
    mark: "×",
    muted: true,
    title: "Payment link expired",
    body: "This link is no longer valid. Head back to Discord and run /buy again to get a fresh one.",
  },
  canceled: {
    mark: "×",
    muted: true,
    title: "Payment canceled",
    body: "No charge was made. You can head back to Discord and try again whenever you like.",
  },
  paid: {
    mark: "✓",
    muted: false,
    title: "Payment complete",
    body: "Thanks! Your purchase is being delivered in Discord right now - check your DMs from the bot. You can close this tab.",
  },
};

export default async function PaidPage({ searchParams }) {
  const params = (await searchParams) || {};
  const state =
    params.expired === "1" ? STATES.expired : params.canceled === "1" ? STATES.canceled : STATES.paid;

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0a0710] px-6">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0d0a12] p-10 text-center">
        <span
          className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full text-3xl font-black ${
            state.muted ? "bg-white/10 text-white/50" : "bg-[#b66dff]/15 text-[#b66dff]"
          }`}
          aria-hidden="true"
        >
          {state.mark}
        </span>

        <h1 className="mt-6 text-2xl font-black text-white">{state.title}</h1>

        <p className="mt-3 text-sm font-medium leading-relaxed text-white/50">{state.body}</p>

        <p className="mt-8 font-mono text-[10px] tracking-[0.3em] text-white/25">POWERED BY QUICKPAY</p>
      </div>
    </div>
  );
}
