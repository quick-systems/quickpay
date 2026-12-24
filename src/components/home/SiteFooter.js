import Image from "next/image";
import Link from "next/link";

import LanguagePicker from "@/components/i18n/LanguagePicker";
import { getLang, getT } from "@/lib/i18n-server";
import { SITE_LANGS } from "@/lib/site-lang";

const SUPPORT_URL = "https://discord.gg/HJJtYx3jJT";
// Shared with quickshop: shows whether quickpay, its API and checkout are up.
const STATUS_URL = "https://status.kotelek.dev";

export const footerLinkClass =
  "rounded text-sm font-medium text-white/50 outline-none transition-colors duration-200 hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/60";

/**
 * The public site's footer, the same on the homepage and the pages around it.
 *
 * lang        the page's language; the homepage leaves it to the visitor's, as it always did
 * langs       what the language picker offers: the homepage's 19, or English and Polish on pages that only have those
 * anchorBase  "/" on pages other than the homepage, so Features, How it works and Pricing lead back to its sections
 * extra       one more link column, for the pages that list the landing pages
 */
export default async function SiteFooter({ lang: pageLang, langs = SITE_LANGS, anchorBase = "", extra = null }) {
  const [visitorLang, t] = await Promise.all([pageLang ? null : getLang(), getT()]);
  const lang = pageLang ?? visitorLang;
  // The legal documents are in English and Polish; every other language links to the English ones.
  const legalLang = lang === "pl" ? "pl" : "en";

  return (
    <footer className="relative border-t border-white/[0.08]">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#b66dff]/50 to-transparent" aria-hidden="true" />
      <div className="mx-auto grid w-full max-w-6xl gap-10 px-5 pb-10 pt-14 sm:px-6 md:grid-cols-[1.2fr_2fr] md:gap-12">
        <div className="max-w-xs">
          <Link href="/" className="flex w-fit items-center gap-2.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[#b66dff]/60">
            <Image src="/logo.webp" width={24} height={24} alt={t("quickpay logo")} />
            <span className="font-mono text-xs font-bold tracking-[0.2em] text-white">
              quick<span className="text-[#b66dff]">pay</span>
            </span>
          </Link>
          <p className="mt-4 text-sm leading-relaxed text-white/50">{t("Payments for Discord servers and websites, paid straight to your own Stripe account.")}</p>
        </div>
        <nav aria-label={t("Footer")} className={`grid grid-cols-2 gap-x-6 gap-y-8 ${extra ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-3"}`}>
          {extra}
          <div>
            <p className="text-[13px] font-semibold text-white/85">{t("Product")}</p>
            <ul className="mt-4 flex flex-col gap-3">
              <li>
                <Link href={`${anchorBase}#product`} className={footerLinkClass}>
                  {t("Features")}
                </Link>
              </li>
              <li>
                <Link href={`${anchorBase}#journey`} className={footerLinkClass}>
                  {t("How it works")}
                </Link>
              </li>
              <li>
                <Link href={`${anchorBase}#pricing`} className={footerLinkClass}>
                  {t("nav::Pricing")}
                </Link>
              </li>
            </ul>
          </div>
          <div>
            <p className="text-[13px] font-semibold text-white/85">{t("Resources")}</p>
            <ul className="mt-4 flex flex-col gap-3">
              <li>
                <Link href="/docs" className={footerLinkClass}>
                  {t("Docs")}
                </Link>
              </li>
              <li>
                <a href={SUPPORT_URL} target="_blank" rel="noopener noreferrer" className={footerLinkClass}>
                  {t("Support")}
                </a>
              </li>
              <li>
                <a href={STATUS_URL} target="_blank" rel="noopener noreferrer" className={footerLinkClass}>
                  {t("Status")}
                </a>
              </li>
            </ul>
          </div>
          <div>
            <p className="text-[13px] font-semibold text-white/85">{t("Legal")}</p>
            <ul className="mt-4 flex flex-col gap-3">
              <li>
                <Link href={`/terms?lang=${legalLang}`} className={footerLinkClass}>
                  {t("Terms")}
                </Link>
              </li>
              <li>
                <Link href={`/privacy?lang=${legalLang}`} className={footerLinkClass}>
                  {t("Privacy")}
                </Link>
              </li>
              <li>
                <Link href={`/seller-terms?lang=${legalLang}`} className={footerLinkClass}>
                  {t("Seller terms")}
                </Link>
              </li>
              <li>
                <Link href={`/cookies?lang=${legalLang}`} className={footerLinkClass}>
                  {t("Cookies")}
                </Link>
              </li>
              <li>
                <Link href={`/dpa?lang=${legalLang}`} className={footerLinkClass}>
                  {t("Data processing")}
                </Link>
              </li>
            </ul>
          </div>
        </nav>
      </div>
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 border-t border-white/[0.06] px-5 py-6 sm:px-6">
        <LanguagePicker value={lang} langs={langs} label={t("Language")} align="left" placement="top" />
        <p className="text-sm font-medium text-white/50">
          Copyright &copy; 2024-{new Date().getFullYear()}{" "}
          <Link href="https://kotelek.dev" target="_blank" className="rounded font-bold text-[#c99bff] outline-none transition-colors duration-200 hover:text-white focus-visible:ring-2 focus-visible:ring-[#b66dff]/60">
            xKotelek
          </Link>
        </p>
      </div>
    </footer>
  );
}
