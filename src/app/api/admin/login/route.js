import { checkPassword, isAdminConfigured, sessionCookie } from "@/lib/admin-auth";
import { rateLimit, clientIp, networkKey, currentCount, tooManyRequests } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const FAILED_KEY = "admin-login:failed";
const FAILED_LIMIT = 50;
const FAILED_WINDOW_MS = 15 * 60_000;
const ATTEMPTS_KEY = "admin-login:attempts";
const CHECKED_KEY = "admin-login:checked";
const CHECKED_LIMIT = 3;
const CHECKED_WINDOW_MS = 60_000;
const SLOW_LIMIT = 3;

export async function POST(request) {
  if (!isAdminConfigured()) {
    return Response.json({ error: true, message: "Not found" }, { status: 404 });
  }

  const client = networkKey(clientIp(request));
  const limit = await rateLimit(`admin-login:${client}`, {
    limit: 5,
    windowMs: 60_000,
    failClosed: true,
  });
  if (!limit.ok) return tooManyRequests(limit.retryAfter);

  const attempt = await rateLimit(ATTEMPTS_KEY, {
    limit: FAILED_LIMIT,
    windowMs: FAILED_WINDOW_MS,
    failClosed: true,
  });
  if (!attempt.ok || (await currentCount(FAILED_KEY)) > FAILED_LIMIT) {
    const slowKey = `admin-login:slow:${client}`;
    if ((await currentCount(slowKey)) >= SLOW_LIMIT) {
      return tooManyRequests(Math.ceil(FAILED_WINDOW_MS / 1000));
    }
    const checked = await rateLimit(CHECKED_KEY, {
      limit: CHECKED_LIMIT,
      windowMs: CHECKED_WINDOW_MS,
      failClosed: true,
    });
    if (!checked.ok) return tooManyRequests(checked.retryAfter);
    const slow = await rateLimit(slowKey, {
      limit: SLOW_LIMIT,
      windowMs: FAILED_WINDOW_MS,
      failClosed: true,
    });
    if (!slow.ok) return tooManyRequests(slow.retryAfter);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: true, message: "Body must be JSON" }, { status: 400 });
  }

  if (!checkPassword(body?.password)) {
    const failed = await rateLimit(FAILED_KEY, {
      limit: FAILED_LIMIT,
      windowMs: FAILED_WINDOW_MS,
      failClosed: true,
    });
    if (failed.count === FAILED_LIMIT + 1) {
      console.error(`admin login: more than ${FAILED_LIMIT} wrong passwords in 15 minutes, slowing every address down`);
    }
    if (!failed.ok) return tooManyRequests(failed.retryAfter);
    return Response.json({ error: true, message: "Incorrect password" }, { status: 401 });
  }

  const cookie = sessionCookie();
  const response = Response.json({ error: false });
  response.headers.append(
    "Set-Cookie",
    [
      `${cookie.name}=${cookie.value}`,
      `Path=${cookie.options.path}`,
      `Max-Age=${cookie.options.maxAge}`,
      "HttpOnly",
      "SameSite=Lax",
      cookie.options.secure ? "Secure" : null,
    ]
      .filter(Boolean)
      .join("; "),
  );
  return response;
}

export async function DELETE() {
  const response = Response.json({ error: false });
  response.headers.append("Set-Cookie", "qp_admin=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax");
  return response;
}
