import { notFound } from "next/navigation";
import { Suspense } from "react";

import AdminLogin from "@/components/admin/AdminLogin";
import IncomeAlert from "@/components/admin/IncomeAlert";
import AdminPanel from "@/components/admin/AdminPanel";
import { isAdmin, isAdminConfigured } from "@/lib/admin-auth";
import { getAdminStats } from "@/lib/admin-stats";
import { ownWebsites } from "@/lib/embed-test";
import { listPlanGrants } from "@/lib/plan-grants";
import { getSession } from "@/lib/session";

// Admin figures must always be live.
export const dynamic = "force-dynamic";

export const metadata = {
  title: "Admin",
  robots: { index: false, follow: false, nocache: true },
};

async function embedTester() {
  const session = await getSession();
  const userId = session?.user?.id;
  if (!userId) return { signedIn: false, websites: [] };
  return { signedIn: true, websites: await ownWebsites(userId) };
}

export default async function AdminPage() {
  if (!isAdminConfigured()) notFound();

  if (!(await isAdmin())) return <AdminLogin />;

  const [stats, tester, grants] = await Promise.all([getAdminStats(), embedTester(), listPlanGrants()]);
  return (
    <AdminPanel
      stats={stats}
      tester={tester}
      grants={grants}
      incomeAlert={
        <Suspense fallback={null}>
          <IncomeAlert />
        </Suspense>
      }
    />
  );
}
