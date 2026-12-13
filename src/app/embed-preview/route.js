import { SANDBOX_HEADERS, sandboxOptions, sandboxPage } from "@/lib/embed-sandbox";
import { EMBED_PAGE_LIMIT, ownButton } from "@/lib/embed-test";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

const notFound = () => new Response("Not found", { status: 404, headers: SANDBOX_HEADERS });

export async function GET(request) {
  const session = await getSession();
  const userId = session?.user?.id;
  if (!userId) return notFound();

  const limit = await rateLimit(`embed-preview:${userId}`, { ...EMBED_PAGE_LIMIT, failClosed: true });
  if (!limit.ok) return tooManyRequests(limit.retryAfter);

  const params = request.nextUrl.searchParams;
  const button = await ownButton(userId, params.get("website"), params.get("button"));
  if (!button) return notFound();

  const page = sandboxPage({ websiteId: button.websiteId, buttonId: button.id, title: button.name, options: sandboxOptions(params, { full: false }) });
  return new Response(page, { headers: SANDBOX_HEADERS });
}
