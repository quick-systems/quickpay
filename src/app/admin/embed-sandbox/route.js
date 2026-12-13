import { readAdminToken } from "@/lib/admin-auth";
import { SANDBOX_HEADERS, sandboxOptions, sandboxPage } from "@/lib/embed-sandbox";
import { EMBED_PAGE_LIMIT, adminUser, ownButton } from "@/lib/embed-test";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const notFound = () => new Response("Not found", { status: 404, headers: SANDBOX_HEADERS });

export async function GET(request) {
  const who = await adminUser();
  if (who.status) return notFound();

  const params = request.nextUrl.searchParams;
  const token = readAdminToken(params.get("t"));
  if (!token || token.uid !== who.user.id) return notFound();

  const limit = await rateLimit(`embed-test-page:${who.user.id}`, { ...EMBED_PAGE_LIMIT, failClosed: true });
  if (!limit.ok) return tooManyRequests(limit.retryAfter);

  const button = await ownButton(who.user.id, token.w, token.b);
  if (!button) return notFound();

  const page = sandboxPage({ websiteId: button.websiteId, buttonId: button.id, title: button.name, options: sandboxOptions(params) });
  return new Response(page, { headers: SANDBOX_HEADERS });
}
