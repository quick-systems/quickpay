import { notFound } from "next/navigation";

import AdminLogin from "@/components/admin/AdminLogin";
import AdminPanel from "@/components/admin/AdminPanel";
import { isAdmin, isAdminConfigured } from "@/lib/admin-auth";
import { getAdminStats } from "@/lib/admin-stats";

// Every number here is live, and a cached admin page is a page that lies.
export const dynamic = "force-dynamic";

export const metadata = {
  title: "Admin",
  // Belt and braces alongside robots.js: this must never be indexed, and it
  // must never appear in a referrer sent to a seller's own site either.
  robots: { index: false, follow: false, nocache: true },
};

/**
 * The admin panel.
 *
 * Auth is checked here rather than in middleware because the cookie is an HMAC
 * and middleware runs on the Edge runtime, which has no Node crypto. A server
 * component runs on Node and is the authoritative check anyway, so doing it
 * here is both simpler and stricter than a redirect would be.
 *
 * When the password is unset the route 404s rather than rendering a login form,
 * so a deployment that never configured one does not advertise that a panel
 * exists.
 */
export default async function AdminPage() {
  if (!isAdminConfigured()) notFound();

  if (!(await isAdmin())) return <AdminLogin />;

  const stats = await getAdminStats();
  return <AdminPanel stats={stats} />;
}
