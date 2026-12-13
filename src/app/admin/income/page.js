import { notFound } from "next/navigation";

import AdminLogin from "@/components/admin/AdminLogin";
import IncomePanel, { IncomeError } from "@/components/admin/IncomePanel";
import { isAdmin, isAdminConfigured } from "@/lib/admin-auth";
import { pickPeriod } from "@/lib/income";
import { loadIncome } from "@/lib/income-data";

// Not force-dynamic: that would also stop the NBP requests from using the fetch cache.
export const metadata = {
  title: "Income",
  robots: { index: false, follow: false, nocache: true },
};

export default async function IncomePage({ searchParams }) {
  const { period: requested } = await searchParams;
  if (!isAdminConfigured()) notFound();
  if (!(await isAdmin())) return <AdminLogin />;

  const { period, latest } = pickPeriod(requested);
  let data;
  try {
    data = await loadIncome({ quarter: period.quarter });
  } catch (error) {
    console.error(`income ${period.quarter} could not be read:`, error?.code ?? error?.message ?? error);
    return <IncomeError period={period} latest={latest} />;
  }
  return <IncomePanel data={data} period={period} latest={latest} />;
}
