import { adminFail, adminOk, readAdminBody, themeAdminRequest } from "@/lib/theme-admin-server";
import { parseThemeInput, runThemeAction, themeDetail, validThemeId } from "@/lib/theme-review";

export const dynamic = "force-dynamic";

export async function GET(request, { params }) {
  const guard = await themeAdminRequest(request);
  if (guard.error) return guard.error;
  const { id } = await params;
  const detail = validThemeId(id) ? await themeDetail(guard.prisma, id) : null;
  if (!detail) return adminFail("Theme not found", 404);
  return adminOk(detail);
}

export async function POST(request, { params }) {
  const guard = await themeAdminRequest(request, { mutation: true });
  if (guard.error) return guard.error;
  const { id } = await params;
  if (!validThemeId(id)) return adminFail("Theme not found", 404);
  const read = await readAdminBody(request);
  if (read.error) return read.error;
  const parsed = parseThemeInput(read.body);
  if (parsed.error) return adminFail(parsed.error, 400);
  const result = await runThemeAction({ prisma: guard.prisma, admin: guard.admin, app: guard.app, id, input: parsed.input });
  if (!result.ok) return adminFail(result.message, result.status);
  return adminOk({ theme: result.theme, events: result.events });
}
