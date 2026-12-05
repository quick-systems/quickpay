import { adminFail, adminOk, readAdminBody, themeAdminRequest } from "@/lib/theme-admin-server";
import { parseSlugInput, runSlugAction, validSlug } from "@/lib/theme-review";

export const dynamic = "force-dynamic";

export async function POST(request, { params }) {
  const guard = await themeAdminRequest(request, { mutation: true });
  if (guard.error) return guard.error;
  const { slug } = await params;
  if (!validSlug(slug)) return adminFail("Slug not found", 404);
  const read = await readAdminBody(request);
  if (read.error) return read.error;
  const parsed = parseSlugInput(read.body);
  if (parsed.error) return adminFail(parsed.error, 400);
  const result = await runSlugAction({ prisma: guard.prisma, admin: guard.admin, app: guard.app, slug, input: parsed.input });
  if (!result.ok) return adminFail(result.message, result.status);
  return adminOk({ slugs: result.slugs });
}
