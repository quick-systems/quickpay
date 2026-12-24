import { currentWorkspace } from "@/lib/workspace";
import { prisma } from "@/lib/prisma";
import { ROLE_LABELS, workspacesOf } from "@/lib/team";
import { reacceptanceNeeded } from "@/lib/legal";
import { getLang, getT } from "@/lib/i18n-server";
import Link from "next/link";
import DashNav from "@/components/dash/nav/DashNav";
import LegalReacceptBanner from "@/components/legal/LegalReacceptBanner";
import DashProvider from "@/components/i18n/DashProvider";

export default async function DashLayout({ children }) {
  const workspace = await currentWorkspace();
  const { user } = workspace;
  const teams = await workspacesOf(prisma, user.id);
  const legal = await reacceptanceNeeded(user.id);
  const lang = await getLang();
  const t = await getT();

  return (
    <DashProvider lang={lang}>
      <div className="qp-dash min-h-screen lg:flex">
        <a
          href="#dash-main"
          className="sr-only z-[60] rounded-qp-small bg-qp-accent-strong px-4 py-2.5 text-sm font-semibold text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
        >
          {t("Skip to content")}
        </a>
        <DashNav
          user={{ name: user.name, email: user.email, image: user.image }}
          workspace={{
            own: workspace.own,
            sellerId: workspace.own ? null : workspace.sellerId,
            permissions: workspace.permissions,
          }}
          teams={teams}
        />
        <div className="flex min-w-0 flex-1 flex-col max-lg:min-h-[calc(100dvh-3.5rem)]">
          {!workspace.own && (
            <p className="border-b border-qp-accent/25 bg-qp-accent/[0.1] px-4 py-2.5 text-sm text-qp-text sm:px-6 lg:px-8">
              {t("You are working in {name}'s account as {role}.", { name: workspace.sellerName || t("a team"), role: t(ROLE_LABELS[workspace.role] ?? "") })}
            </p>
          )}
          <main id="dash-main" tabIndex={-1} className="mx-auto w-full max-w-[1184px] flex-1 px-4 pb-12 pt-6 outline-none sm:px-6 lg:px-8 lg:pt-8">
            {legal.length > 0 && <LegalReacceptBanner documents={legal} />}
            {children}
          </main>
          <footer className="mx-auto flex w-full max-w-[1184px] flex-wrap gap-x-5 px-4 pb-24 pt-2 text-qp-hint text-qp-text-3 sm:px-6 md:pb-6 lg:px-8">
            {[
              ["/", t("Homepage")],
              ["/docs", t("Docs")],
            ].map(([href, label]) => (
              <Link
                key={href}
                href={href}
                className="rounded-qp-small py-2.5 outline-none transition-colors duration-150 hover:text-white focus-visible:ring-2 focus-visible:ring-qp-accent/60"
              >
                {label}
              </Link>
            ))}
          </footer>
        </div>
      </div>
    </DashProvider>
  );
}
