import Image from "next/image";
import Link from "next/link";

import { buttonClass } from "@/components/ui/styles";
import LanguageSwitch from "@/components/i18n/LanguageSwitch";

export default function LegalPage({ eyebrow, title, subtitle, blocks }) {
  return (
    <div className="min-h-screen">
      {/* Terms and privacy run long, so the Back link stays in reach. */}
      <header className="sticky top-0 z-50 border-b border-white/10 bg-black/80 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between px-6 py-5">
          <Link href="/" className="flex items-center gap-3 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[#b66dff]/60">
            <Image src="/logo.webp" width={32} height={32} alt="quickpay logo" />
            <span className="font-mono text-sm font-bold tracking-[0.2em] text-white">
              quick<span className="text-[#b66dff]">pay</span>
            </span>
          </Link>
          <Link href="/" className={buttonClass("secondary")}>
            Back
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-6 py-16">
        <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">{eyebrow}</p>
        <h1 className="mt-4 text-4xl font-black text-white">{title}</h1>
        {subtitle && <p className="mt-3 text-base font-medium text-white/50">{subtitle}</p>}

        <div className="mt-12 flex flex-col gap-6">
          {blocks.map((block, index) =>
            block.tag === "heading" ? (
              <h2 key={index} className="mt-6 text-xl font-bold text-white first:mt-0">
                {block.text}
              </h2>
            ) : (
              <p key={index} className="border-l border-white/10 pl-5 text-sm font-medium leading-relaxed text-white/50">
                {block.text}
              </p>
            )
          )}
        </div>
      </main>

      <footer className="border-t border-white/10">
        <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-4 px-6 py-8">
          <p className="font-mono text-xs tracking-[0.2em] text-white/30">QUICKPAY</p>
          <LanguageSwitch />
          <p className="text-sm font-medium text-white/40">
            Copyright &copy; 2024-{new Date().getFullYear()}{" "}
            <Link href="https://kotelek.dev" target="_blank" className="rounded font-bold text-[#c99bff] outline-none transition-colors duration-200 hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/60">
              xKotelek
            </Link>
          </p>
        </div>
      </footer>
    </div>
  );
}
