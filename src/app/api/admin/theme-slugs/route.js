import { adminOk, themeAdminRequest } from "@/lib/theme-admin-server";
import { slugClaims } from "@/lib/theme-review";

export const dynamic = "force-dynamic";

export async function GET(request) {
  const guard = await themeAdminRequest(request);
  if (guard.error) return guard.error;
  return adminOk({ slugs: await slugClaims(guard.prisma) });
}
