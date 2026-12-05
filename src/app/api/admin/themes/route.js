import { adminOk, themeAdminRequest } from "@/lib/theme-admin-server";
import { adminOverview } from "@/lib/theme-review";

export const dynamic = "force-dynamic";

export async function GET(request) {
  const guard = await themeAdminRequest(request);
  if (guard.error) return guard.error;
  const overview = await adminOverview(guard.prisma);
  return adminOk({ app: guard.app, admin: { name: guard.admin.discordUsername || guard.admin.name, source: guard.admin.source }, ...overview });
}
