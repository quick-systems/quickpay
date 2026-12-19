"use client";

import { useState } from "react";

import { useT } from "@/components/i18n/I18nProvider";
import { msg } from "@/lib/i18n";
import { useSequence } from "@/components/home/hooks";
import { AppTag, BotAvatar, CheckIcon, LockIcon, Spinner } from "@/components/home/ui";

const PRODUCTS = [
  { id: "vip", name: msg("VIP rank"), amount: 9.99, note: msg("Role for 30 days"), role: "VIP", color: "#f0b232" },
  { id: "kit", name: msg("Server booster kit"), amount: 4.99, note: msg("3 left"), role: "Booster", color: "#f47fff" },
  { id: "mvp", name: msg("Lifetime MVP"), amount: 24.99, note: msg("Role forever"), role: "MVP", color: "#23a55a" },
];

const CHANNELS = ["announcements", "shop", "general"];

function Message({ children, author, app = false, ephemeral = false, t }) {
  return (
    <div className="flex gap-3">
      {app ? <BotAvatar className="mt-0.5 h-9 w-9" /> : <span className="mt-0.5 h-9 w-9 shrink-0 rounded-full bg-[#5865f2]" aria-hidden="true" />}
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-[13px]">
          <span className="font-semibold text-white">{author}</span>
          {app && <AppTag />}
          <span className="text-[11px] text-[#949ba4]">{t("Today at {time}", { time: "18:42" })}</span>
        </p>
        <div className="mt-1">{children}</div>
        {ephemeral && <p className="mt-1.5 text-[11px] text-[#949ba4]">{t("Only you can see this")}</p>}
      </div>
    </div>
  );
}

function DiscordButton({ children, onClick, tone = "blurple", disabled }) {
  const tones = {
    blurple: "bg-[#5865f2] hover:bg-[#4752c4] text-white",
    gray: "bg-[#4e5058] hover:bg-[#6d6f78] text-white",
    green: "bg-[#248046] hover:bg-[#1a6334] text-white",
  };
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center gap-1.5 rounded-[4px] px-4 py-1.5 text-[13px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-white/70 disabled:cursor-default disabled:opacity-60 ${tones[tone]}`}
    >
      {children}
    </button>
  );
}

export default function DiscordDemo() {
  const t = useT();
  const run = useSequence();
  const [stage, setStage] = useState("shop");
  const [picked, setPicked] = useState(null);
  const product = PRODUCTS.find((item) => item.id === picked) ?? PRODUCTS[0];
  const price = t.money(product.amount, "USD");

  const pick = (id) => {
    setPicked(id);
    setStage("almost");
  };
  const pay = () => {
    setStage("processing");
    run([
      [1100, () => setStage("received")],
      [1500, () => setStage("complete")],
    ]);
  };
  const reset = () => {
    run([]);
    setPicked(null);
    setStage("shop");
  };

  const delivered = stage === "complete";

  return (
    <div className="relative">
      <div className="lp-frame overflow-hidden p-0">
        <div className="lp-discord flex h-[500px] text-left sm:h-[560px]">
          <div className="hidden w-[68px] shrink-0 flex-col items-center gap-2 bg-[var(--dc-rail)] py-3 sm:flex" aria-hidden="true">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#5865f2] text-sm font-bold text-white">BH</span>
            <span className="h-0.5 w-8 rounded bg-white/10" />
            <span className="h-12 w-12 rounded-full bg-[#2b2d31]" />
            <span className="h-12 w-12 rounded-full bg-[#2b2d31]" />
          </div>
          <div className="hidden w-48 shrink-0 flex-col bg-[var(--dc-side)] md:flex">
            <p className="border-b border-black/20 px-4 py-3 text-[14px] font-semibold text-white">Blockhaven</p>
            <div className="space-y-0.5 p-2">
              {CHANNELS.map((name) => (
                <p
                  key={name}
                  className={`flex items-center gap-1.5 rounded px-2 py-1.5 text-[14px] ${name === "shop" ? "bg-[#404249] text-white" : "text-[#949ba4]"}`}
                >
                  <span className="text-lg leading-none text-[#80848e]">#</span>
                  {name}
                </p>
              ))}
            </div>
            <div className="mt-auto flex items-center gap-2 bg-[#232428] px-2 py-2">
              <span className="h-8 w-8 rounded-full bg-[#5865f2]" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-white">mira</p>
                <p className="flex h-4 items-center gap-1 text-[11px] text-[#949ba4]">
                  {delivered ? (
                    <span key={product.id} className="lp-pop-in inline-flex items-center gap-1 rounded bg-white/5 px-1.5">
                      <span className="h-2 w-2 rounded-full" style={{ background: product.color }} />
                      {product.role}
                    </span>
                  ) : (
                    t("Online")
                  )}
                </p>
              </div>
            </div>
          </div>

          <div className="relative flex min-w-0 flex-1 flex-col">
            <div className="flex items-center gap-2 border-b border-black/20 px-4 py-3 text-[15px] font-semibold text-white">
              <span className="text-xl leading-none text-[#80848e]">#</span> shop
            </div>

            <div className="flex-1 space-y-4 overflow-hidden px-4 py-4" aria-live="polite">
              <p className="flex items-center gap-1.5 pl-12 text-[12px] text-[#949ba4]">
                <span className="font-semibold text-[#dbdee1]">mira</span> {t("used")} <span className="rounded bg-[#5865f2]/30 px-1 text-[#c9cdfb]">/buy</span>
              </p>

              {stage === "shop" && (
                <Message app ephemeral author="quickpay" t={t}>
                  <div className="lp-dc-card max-w-[400px] p-3">
                    <p className="text-[15px] font-semibold text-white">{t("Shop")}</p>
                    <p className="text-[12px] text-[#b5bac1]">{t("Pick a product to get a payment link.")}</p>
                    <div className="mt-3 space-y-1.5">
                      {PRODUCTS.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => pick(item.id)}
                          className="flex w-full items-center justify-between gap-3 rounded-md bg-[#1e1f22] px-3 py-2 text-left outline-none transition-colors hover:bg-[#35373c] focus-visible:ring-2 focus-visible:ring-[#5865f2]"
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-[13px] font-semibold text-white">{t(item.name)}</span>
                            <span className="block text-[11px] text-[#949ba4]">{t(item.note)}</span>
                          </span>
                          <span className="shrink-0 text-[13px] font-medium text-[#dbdee1]">{t.money(item.amount, "USD")}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </Message>
              )}

              {stage === "almost" && (
                <Message app ephemeral author="quickpay" t={t}>
                  <div className="lp-dc-card lp-pop-in max-w-[400px] p-3">
                    <p className="text-[15px] font-semibold text-white">{t("Almost there")}</p>
                    <p className="mt-1 text-[13px] text-[#dbdee1]">
                      <span className="font-semibold">{t(product.name)}</span> · {price}
                    </p>
                    <p className="mt-2 text-[11px] text-[#949ba4]">{t("You are buying from this server's seller. quickpay runs the checkout.")}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <DiscordButton onClick={pay}>
                        <LockIcon /> {t("Pay now")}
                      </DiscordButton>
                      <DiscordButton tone="gray" onClick={reset}>
                        {t("Back")}
                      </DiscordButton>
                    </div>
                  </div>
                </Message>
              )}

              {(stage === "received" || stage === "complete") && (
                <Message app ephemeral author="quickpay" t={t}>
                  <div className="lp-dc-card lp-pop-in max-w-[400px] p-3" style={{ borderLeftColor: delivered ? "#23a55a" : undefined }}>
                    <p className="flex items-center gap-1.5 text-[15px] font-semibold text-white">
                      {delivered ? <CheckIcon className="h-4 w-4 text-[#23a55a]" /> : <Spinner className="h-3.5 w-3.5 text-[#949ba4]" />}
                      {delivered ? t("Payment complete") : t("Payment received")}
                    </p>
                    <p className="mt-1 text-[13px] text-[#dbdee1]">
                      {delivered
                        ? t("Thanks for your support. {product} is now yours.", { product: <strong key="p">{t(product.name)}</strong> })
                        : t("Delivering your order...")}
                    </p>
                    {delivered && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <span className="inline-flex rounded-[4px] bg-[#4e5058] px-4 py-1.5 text-[13px] font-medium text-white">{t("Receipt")}</span>
                      </div>
                    )}
                  </div>
                </Message>
              )}

              {delivered && (
                <div className="lp-pop-in ml-12 flex max-w-[400px] items-center gap-3 rounded-lg border border-white/[0.06] bg-[#2b2d31] px-3 py-2.5">
                  <BotAvatar className="h-7 w-7" />
                  <div className="min-w-0 text-[12px]">
                    <p className="font-semibold text-white">{t("New direct message from quickpay")}</p>
                    <p className="truncate text-[#b5bac1]">{t("Your {role} role is active. Welcome in!", { role: product.role })}</p>
                  </div>
                </div>
              )}
            </div>

            {stage === "processing" && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]">
                <div className="lp-pop-in w-full max-w-[300px] rounded-xl bg-white p-4 text-[#1a1f36] shadow-2xl">
                  <p className="text-[11px] font-medium text-[#697386]">Blockhaven</p>
                  <p className="mt-1 text-sm font-semibold">{t(product.name)}</p>
                  <p className="text-2xl font-semibold tabular-nums">{price}</p>
                  <div className="mt-3 space-y-2">
                    <div className="rounded-md border border-[#e3e8ee] px-3 py-2 text-[12px] text-[#697386]">mira@example.com</div>
                    <div className="rounded-md border border-[#e3e8ee] px-3 py-2 text-[12px] text-[#697386]">4242 4242 4242 4242</div>
                  </div>
                  <div className="mt-3 flex h-9 items-center justify-center gap-2 rounded-md bg-[#635bff] text-[13px] font-semibold text-white">
                    <Spinner className="h-3.5 w-3.5" /> {t("Processing")}
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-3 border-t border-black/20 px-4 py-2.5">
              <p className="text-[11px] text-[#949ba4]">{t("Interactive demo. No payment is made.")}</p>
              <button
                type="button"
                onClick={reset}
                className="shrink-0 whitespace-nowrap rounded px-2 py-1 text-[12px] font-medium text-[#dbdee1] outline-none transition-colors hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-[#5865f2]"
              >
                {t("Run /buy again")}
              </button>
            </div>
          </div>
        </div>
      </div>
      <SellerView product={delivered ? product : null} t={t} />
    </div>
  );
}

// What the seller sees: the bot posts every sale to the server's sale alert channel. Alerts are sent in English.
function SellerView({ product, t }) {
  return (
    <div className="relative z-10 mt-4 lg:absolute lg:right-6 lg:top-20 lg:mt-0 lg:w-[300px]">
      <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.2em] text-[#d9c2ff]">{t("What you see")}</p>
      <div className="lp-discord rounded-xl border border-white/10 p-3.5 shadow-[0_30px_70px_-20px_rgba(0,0,0,0.9)]">
        <p className="flex items-center gap-1.5 text-[12px] font-semibold text-[#949ba4]">
          <span className="text-base leading-none text-[#80848e]">#</span> sales
        </p>
        {product ? (
          <div key={product.id} className="lp-slide-in mt-2.5 flex gap-2.5">
            <BotAvatar className="h-8 w-8" />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 text-[12px]">
                <span className="font-semibold text-white">quickpay</span>
                <AppTag />
              </p>
              <div className="lp-dc-card mt-1 p-2.5" style={{ borderLeftColor: "#23a55a" }}>
                <p className="text-[13px] font-semibold text-white">New sale</p>
                <p className="mt-0.5 text-[12px] text-[#dbdee1]">
                  <strong>{t(product.name)}</strong> sold for {product.amount.toFixed(2)} USD.
                </p>
              </div>
            </div>
          </div>
        ) : (
          <p className="mt-2.5 rounded-lg border border-dashed border-white/10 px-3 py-4 text-center text-[12px] text-[#949ba4]">{t("Sale alerts land here.")}</p>
        )}
      </div>
    </div>
  );
}
