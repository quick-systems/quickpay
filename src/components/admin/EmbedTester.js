"use client";

import { useEffect, useMemo, useState } from "react";

import { formatMoney } from "@/lib/currencies";
import { SANDBOX_CHOICES, SANDBOX_LABEL_MAX, sandboxQuery } from "@/lib/embed-sandbox";

const NAMES = {
  bg: { light: "Light", dark: "Dark" },
  variant: { site: "Site design", solid: "Solid", outline: "Outline", soft: "Soft" },
  shape: { site: "Site design", square: "Square", rounded: "Rounded", pill: "Pill" },
  state: { live: "Live", unavailable: "Unavailable", loading: "Loading" },
};

const fieldClass =
  "w-full rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-sm font-medium text-white outline-none transition-colors duration-150 focus:border-[#b66dff]/50 focus-visible:ring-2 focus-visible:ring-[#b66dff]/40";

function Segmented({ label, value, options, names, onChange }) {
  return (
    <div>
      <p className="mb-1.5 font-mono text-[10px] tracking-[0.2em] text-white/35">{label.toUpperCase()}</p>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1 rounded-lg border border-white/10 bg-white/[0.03] p-1">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={value === option}
            onClick={() => onChange(option)}
            className={`flex-1 cursor-pointer rounded-md px-2.5 py-1.5 text-xs font-bold outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-[#b66dff]/60 ${
              value === option ? "bg-white/10 text-white" : "text-white/45 hover:text-white"
            }`}
          >
            {names[option] ?? option}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function EmbedTester({ signedIn, websites }) {
  const [websiteId, setWebsiteId] = useState(websites[0]?.id ?? "");
  const website = websites.find((site) => site.id === websiteId) ?? null;
  const [buttonId, setButtonId] = useState(website?.buttons[0]?.id ?? "");
  const [options, setOptions] = useState({ bg: "light", variant: "site", shape: "site", state: "live", label: "", open: false });
  const [label, setLabel] = useState("");
  const [device, setDevice] = useState("desktop");
  const [test, setTest] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    if (!test) return undefined;
    const timer = setTimeout(() => setExpired(true), test.expiresInMs);
    return () => clearTimeout(timer);
  }, [test]);

  useEffect(() => {
    const timer = setTimeout(() => setOptions((current) => (current.label === label ? current : { ...current, label })), 400);
    return () => clearTimeout(timer);
  }, [label]);

  const pickWebsite = (id) => {
    setWebsiteId(id);
    setButtonId(websites.find((site) => site.id === id)?.buttons[0]?.id ?? "");
    setTest(null);
    setExpired(false);
  };

  const pickButton = (id) => {
    setButtonId(id);
    setTest(null);
    setExpired(false);
  };

  const set = (key) => (value) => setOptions((current) => ({ ...current, [key]: value }));

  const start = async () => {
    if (!websiteId || !buttonId || busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/admin/embed-test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ websiteId, buttonId }),
      });
      const data = await res.json().catch(() => ({ error: true }));
      if (res.status === 429) setError("Too many tests in a short time. Wait a few minutes and start again.");
      else if (!res.ok || data.error) setError(data.message || "The test could not start.");
      else {
        setExpired(false);
        setTest({ token: data.token, expiresInMs: data.expiresInMs });
      }
    } catch {
      setError("Could not reach quickpay. Check your connection.");
    }
    setBusy(false);
  };

  const src = useMemo(() => {
    if (!test) return null;
    const query = sandboxQuery(options);
    query.set("t", test.token);
    return `/admin/embed-sandbox?${query.toString()}`;
  }, [test, options]);

  if (!signedIn) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#0d0a12] p-6">
        <p className="text-sm font-semibold text-white">Sign in with your own quickpay account to use this tool.</p>
        <p className="mt-1 text-sm font-medium text-white/40">It lists the websites of the account signed in in this browser, never anyone else&apos;s.</p>
        <a href="/auth?callbackUrl=/admin" className="mt-4 inline-flex rounded-lg bg-[#611aa8] px-4 py-2 text-sm font-bold text-white transition-colors duration-150 hover:bg-[#7a2bcc]">
          Sign in
        </a>
      </div>
    );
  }

  if (!websites.length) {
    return <p className="text-sm font-medium text-white/30">Your account has no websites yet. Add one in the dashboard first.</p>;
  }

  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
      <div className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-[#0d0a12] p-5">
        <label className="block">
          <span className="mb-1.5 block font-mono text-[10px] tracking-[0.2em] text-white/35">WEBSITE</span>
          <select value={websiteId} onChange={(event) => pickWebsite(event.target.value)} className={fieldClass}>
            {websites.map((site) => (
              <option key={site.id} value={site.id}>
                {site.domain}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1.5 block font-mono text-[10px] tracking-[0.2em] text-white/35">BUTTON</span>
          <select value={buttonId} onChange={(event) => pickButton(event.target.value)} className={fieldClass} disabled={!website?.buttons.length}>
            {website?.buttons.length ? (
              website.buttons.map((button) => (
                <option key={button.id} value={button.id}>
                  {button.name} · {formatMoney(button.price, button.currency)}
                </option>
              ))
            ) : (
              <option value="">No buttons on this website</option>
            )}
          </select>
        </label>

        <button
          type="button"
          onClick={start}
          disabled={!buttonId || busy}
          className="cursor-pointer rounded-lg bg-[#611aa8] px-4 py-2.5 text-sm font-bold text-white outline-none transition-colors duration-150 hover:bg-[#7a2bcc] focus-visible:ring-2 focus-visible:ring-[#b66dff]/60 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? "Starting..." : test && !expired ? "Restart test" : "Start test"}
        </button>
        {error ? (
          <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-300">
            {error}
          </p>
        ) : null}

        <div className="h-px bg-white/10" />

        <Segmented label="Page" value={options.bg} options={SANDBOX_CHOICES.bg} names={NAMES.bg} onChange={set("bg")} />
        <Segmented label="Width" value={device} options={["desktop", "mobile"]} names={{ desktop: "Desktop", mobile: "Mobile" }} onChange={setDevice} />
        <Segmented label="Button style" value={options.variant} options={SANDBOX_CHOICES.variant} names={NAMES.variant} onChange={set("variant")} />
        <Segmented label="Button shape" value={options.shape} options={SANDBOX_CHOICES.shape} names={NAMES.shape} onChange={set("shape")} />
        <Segmented label="State" value={options.state} options={SANDBOX_CHOICES.state} names={NAMES.state} onChange={set("state")} />
        <label className="block">
          <span className="mb-1.5 block font-mono text-[10px] tracking-[0.2em] text-white/35">LABEL ATTRIBUTE</span>
          <input value={label} maxLength={SANDBOX_LABEL_MAX} onChange={(event) => setLabel(event.target.value)} placeholder="Default text" className={fieldClass} />
        </label>
        <label className="flex cursor-pointer items-center gap-2.5 text-xs font-bold text-white/60">
          <input type="checkbox" checked={options.open} onChange={(event) => set("open")(event.target.checked)} className="h-4 w-4 accent-[#611aa8]" />
          Open the popup when the page loads
        </label>
      </div>

      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-mono text-[10px] tracking-[0.24em] text-white/35">REAL quickpay.v1.js ON A SAMPLE PAGE</p>
          {src && !expired ? (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setReload((n) => n + 1)}
                className="cursor-pointer rounded-lg border border-white/10 px-3 py-1.5 text-xs font-bold text-white/60 transition-colors duration-150 hover:border-[#b66dff]/40 hover:text-white"
              >
                Reload
              </button>
              <a href={src} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-white/10 px-3 py-1.5 text-xs font-bold text-white/60 transition-colors duration-150 hover:border-[#b66dff]/40 hover:text-white">
                Open in a new tab
              </a>
            </div>
          ) : null}
        </div>
        <div className="flex min-h-[560px] items-start justify-center overflow-hidden rounded-2xl border border-white/10 bg-[#07050a] p-3">
          {src && !expired ? (
            <iframe
              key={`${src}#${reload}`}
              title="Website checkout test"
              src={src}
              className="h-[640px] rounded-xl border-0 bg-white transition-[width] duration-300 motion-reduce:transition-none"
              style={{ width: device === "mobile" ? 390 : "100%", maxWidth: "100%" }}
            />
          ) : (
            <p className="m-auto max-w-sm text-center text-sm font-medium text-white/35">
              {expired ? "This test expired. Start it again to keep going." : "Pick a website and a button, then start the test."}
            </p>
          )}
        </div>
        <p className="text-[11px] font-medium leading-relaxed text-white/35">
          The page loads the public script with your real website and button, exactly like a seller&apos;s site. Opening checkout calls the real
          checkout endpoint in dry-run mode: every check runs, but no Stripe session, order, charge or payout is created. Each start is rate
          limited and written to the admin audit log.
        </p>
      </div>
    </div>
  );
}
