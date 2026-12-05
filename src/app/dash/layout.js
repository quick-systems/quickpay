import { requireUser } from "@/lib/session";
import { reacceptanceNeeded } from "@/lib/legal";
import DashHeader from "@/components/dash/DashHeader";
import LegalReacceptBanner from "@/components/legal/LegalReacceptBanner";

export default async function DashLayout({ children }) {
  const user = await requireUser();
  const legal = await reacceptanceNeeded(user.id);

  return (
    <div className="qp-dash min-h-screen">
      <a
        href="#dash-main"
        className="sr-only z-[60] rounded-xl bg-[#611aa8] px-4 py-2.5 text-sm font-bold text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Skip to content
      </a>
      <DashHeader user={{ name: user.name, email: user.email, image: user.image }} />
      <main id="dash-main" tabIndex={-1} className="mx-auto w-full max-w-6xl px-4 py-8 outline-none sm:px-6 sm:py-10">
        {legal.length > 0 && <LegalReacceptBanner documents={legal} />}
        {children}
      </main>
    </div>
  );
}
