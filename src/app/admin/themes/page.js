import { getServerSession } from "next-auth";

import ThemeAdmin, { ThemeAdminGate } from "@/components/admin/ThemeAdmin";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { requireThemeAdmin } from "@/lib/theme-admin";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Quickshop themes",
  robots: { index: false, follow: false, nocache: true },
};

function quickshopOrigin() {
  try {
    return new URL(process.env.NEXT_PUBLIC_QUICKSHOP_URL || "https://quickshop.kotelek.dev").origin;
  } catch {
    return "https://quickshop.kotelek.dev";
  }
}

export default async function QuickshopThemesPage() {
  const session = await getServerSession(authOptions);
  const access = await requireThemeAdmin(session, { prisma });
  if (!access.admin) return <ThemeAdminGate status={access.status} brand="quickpay" />;
  return <ThemeAdmin brand="quickpay" previewBase={quickshopOrigin()} />;
}
