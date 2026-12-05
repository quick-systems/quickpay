import { adminOk, themeAdminRequest, themeAppStatus } from "@/lib/theme-admin-server";

export const dynamic = "force-dynamic";

export async function GET(request) {
  const guard = await themeAdminRequest(request);
  if (guard.error) return guard.error;
  return adminOk({ app: await themeAppStatus() });
}
