import { currentWorkspace } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { ROLE_LABELS, workspacesOf } from "@/lib/team";
import { reacceptanceNeeded } from "@/lib/legal";
import { getLang, getT } from "@/lib/i18n-server";
import DashHeader from "@/components/dash/DashHeader";
import LegalReacceptBanner from "@/components/legal/LegalReacceptBanner";
import { I18nProvider } from "@/components/i18n/I18nProvider";
import PolishProvider from "@/components/i18n/PolishProvider";
import LanguageSwitch from "@/components/i18n/LanguageSwitch";

export default async function DashLayout({ children }) {
  const workspace = await currentWorkspace();
  const { user } = workspace;
  const teams = await workspacesOf(prisma, user.id);
  const legal = await reacceptanceNeeded(user.id);
  const lang = await getLang();
  const t = await getT();
  const Provider = lang === "pl" ? PolishProvider : I18nProvider;

  return (
    <Provider>
      <div className="qp-dash flex min-h-screen flex-col">
        <a
          href="#dash-main"
          className="sr-only z-[60] rounded-qp-small bg-qp-accent-strong px-4 py-2.5 text-sm font-semibold text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
        >
          {t("Skip to content")}
        </a>
        <DashHeader
          user={{ name: user.name, email: user.email, image: user.image }}
          workspace={{
            own: workspace.own,
            sellerId: workspace.own ? null : workspace.sellerId,
            sellerName: workspace.own ? null : workspace.sellerName,
            roleLabel: ROLE_LABELS[workspace.role] ?? "",
            permissions: workspace.permissions,
          }}
          teams={teams}
        />
        <main id="dash-main" tabIndex={-1} className="mx-auto w-full max-w-[1240px] flex-1 px-4 pb-10 pt-6 outline-none sm:px-6 lg:px-8 lg:pt-8">
          {legal.length > 0 && <LegalReacceptBanner documents={legal} />}
          {children}
        </main>
        <footer className="border-t border-qp-line pb-24 md:pb-0">
          <div className="mx-auto flex w-full max-w-[1240px] flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6 lg:px-8">
            <p className="text-xs font-medium text-white/35">quickpay</p>
            <LanguageSwitch value={lang} label={t("Language")} />
          </div>
        </footer>
      </div>
    </Provider>
  );
}
