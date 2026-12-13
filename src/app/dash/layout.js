import { requireUser } from "@/lib/session";
import { reacceptanceNeeded } from "@/lib/legal";
import { getLang, getT } from "@/lib/i18n-server";
import DashHeader from "@/components/dash/DashHeader";
import LegalReacceptBanner from "@/components/legal/LegalReacceptBanner";
import { I18nProvider } from "@/components/i18n/I18nProvider";
import PolishProvider from "@/components/i18n/PolishProvider";
import LanguageSwitch from "@/components/i18n/LanguageSwitch";

export default async function DashLayout({ children }) {
  const user = await requireUser();
  const legal = await reacceptanceNeeded(user.id);
  const lang = await getLang();
  const t = await getT();
  const Provider = lang === "pl" ? PolishProvider : I18nProvider;

  return (
    <Provider>
      <div className="qp-dash flex min-h-screen flex-col">
        <a
          href="#dash-main"
          className="sr-only z-[60] rounded-xl bg-[#611aa8] px-4 py-2.5 text-sm font-bold text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
        >
          {t("Skip to content")}
        </a>
        <DashHeader user={{ name: user.name, email: user.email, image: user.image }} />
        <main id="dash-main" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 outline-none sm:px-6 sm:py-10">
          {legal.length > 0 && <LegalReacceptBanner documents={legal} />}
          {children}
        </main>
        <footer className="border-t border-white/10">
          <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-5 sm:px-6">
            <p className="font-mono text-xs tracking-[0.2em] text-white/30">QUICKPAY</p>
            <LanguageSwitch value={lang} label={t("Language")} />
          </div>
        </footer>
      </div>
    </Provider>
  );
}
