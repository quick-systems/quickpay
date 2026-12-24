import { isStripeConfigured, platformApplicationId } from "@/lib/stripe";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { isLocale } from "@/lib/locales";
import { payLinkInLanguage } from "@/lib/pay-language";
import { sameOrigin } from "@/lib/same-origin";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const refuse = (message, status) => Response.json({ error: true, message }, { status, headers: NO_STORE });

// Asked by the pay page when the buyer picked a language there: answers with the Stripe page in that language.
export async function POST(request, { params }) {
  if (!sameOrigin(request)) return refuse("Not allowed", 403);
  if (!isStripeConfigured() || !platformApplicationId()) return refuse("Payments are not configured", 503);

  const { id } = await params;
  if (typeof id !== "string" || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) return refuse("Unknown checkout", 404);
  const body = await request.json().catch(() => null);
  if (!isLocale(body?.lang)) return refuse("Unsupported language", 400);

  for (const [key, limit] of [[`pay-language:${id}`, 10], [`pay-language-ip:${clientIp(request)}`, 40]]) {
    const limited = await rateLimit(key, { limit, windowMs: 10 * 60_000 });
    if (!limited.ok) return tooManyRequests(limited.retryAfter, NO_STORE);
  }

  try {
    const result = await payLinkInLanguage(id, body.lang);
    if (result.gone) return refuse("This checkout is closed", 410);
    return Response.json({ error: false, url: result.url }, { headers: NO_STORE });
  } catch (error) {
    console.error(`could not change the language of checkout ${id}:`, error?.code ?? error?.message ?? error);
    return refuse("Could not change the language", 502);
  }
}
