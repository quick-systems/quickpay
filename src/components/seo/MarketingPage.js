import Link from "next/link";

import SiteFooter, { footerLinkClass } from "@/components/home/SiteFooter";
import SiteNav from "@/components/home/SiteNav";
import Motion from "@/components/home/Motion";
import { I18nProvider } from "@/components/i18n/I18nProvider";
import PolishProvider from "@/components/i18n/PolishProvider";
import SiteProvider from "@/components/i18n/SiteProvider";
import JsonLd from "@/components/seo/JsonLd";
import { LANGS, msg } from "@/lib/i18n";
import { getT } from "@/lib/i18n-server";

// The landing pages, in the order the footer lists them. Paths match LANDING_PATHS in lib/seo.
export const LANDING_LINKS = Object.freeze([
  { href: "/discord-shop", label: msg("Discord shop bot") },
  { href: "/sell-digital-products", label: msg("Sell digital products") },
  { href: "/website-checkout", label: msg("Website checkout") },
  { href: "/webhooks", label: msg("Payment webhooks") },
  { href: "/creators", label: msg("For creators") },
]);

/** The footer column that links every landing page, so each one is a click away from the others. */
export async function SolutionsColumn() {
  const t = await getT();
  return (
    <div>
      <p className="text-[13px] font-semibold text-white/85">{t("Solutions")}</p>
      <ul className="mt-4 flex flex-col gap-3">
        {LANDING_LINKS.map((link) => (
          <li key={link.href}>
            <Link href={link.href} className={footerLinkClass}>
              {t(link.label)}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The shell of a landing page: the homepage's bar, background, type and footer around the page's own sections.
 * The text is in the language getT() picked for this request (English or Polish on these pages), and the client
 * parts (bar, demos, language switch) get the same language through the provider.
 */
export default async function MarketingPage({ children, jsonLd = null }) {
  const t = await getT();
  const lang = t.lang;
  const Provider = lang === "pl" ? PolishProvider : lang === "en" ? I18nProvider : SiteProvider;
  // These pages are written in English and Polish; with any other language they read in English, so the switch
  // offers the two languages they really have.
  const langs = lang === "en" || lang === "pl" ? LANGS : [...LANGS, lang];

  return (
    <Provider key={lang} lang={lang}>
      <div className="lp relative min-h-screen overflow-x-clip bg-black">
        <SiteNav />
        <Motion />
        <main>{children}</main>
        <SiteFooter lang={lang} langs={langs} anchorBase="/" extra={<SolutionsColumn />} />
      </div>
      <JsonLd data={jsonLd} />
    </Provider>
  );
}
