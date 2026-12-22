import { adminAudit, adminCookieValue, checkPassword, clearCookieHeaders, cookieHeader, endSession, isAdminConfigured, sessionCookie } from "@/lib/admin-auth";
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
  if (!limit.ok) {
    adminAudit("login_throttled", { network: client });
    return tooManyRequests(limit.retryAfter);
  }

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
    adminAudit("login_failure", { network: client });
    if (!failed.ok) return tooManyRequests(failed.retryAfter);
    return Response.json({ error: true, message: "Incorrect password" }, { status: 401 });
  }

  let cookie;
  try {
    cookie = await sessionCookie();
  } catch (error) {
    // Without its server-side row a session could not be ended later, so none is handed out.
    console.error("admin login: the session could not be stored:", error?.code || error?.message || error);
    return Response.json({ error: true, message: "Try again in a minute" }, { status: 503 });
  }
  adminAudit("login_success", { network: client, session: cookie.tag });
  const response = Response.json({ error: false });
  for (const header of clearCookieHeaders()) {
    if (!header.startsWith(`${cookie.name}=`)) response.headers.append("Set-Cookie", header);
  }
  response.headers.append("Set-Cookie", cookieHeader(cookie));
  return response;
}

// Logging out ends the session on the server too, so a copy of the cookie stops working at the same moment.
export async function DELETE(request) {
  let ended = null;
  try {
    ended = await endSession(await adminCookieValue());
  } catch (error) {
    console.error("admin logout: the session could not be ended:", error?.code || error?.message || error);
    const failed = Response.json({ error: true, message: "Could not log out. Try again." }, { status: 503 });
    return failed;
  }
  adminAudit("logout", { network: networkKey(clientIp(request)), session: ended ?? undefined });
  const response = Response.json({ error: false });
  for (const header of clearCookieHeaders()) response.headers.append("Set-Cookie", header);
  return response;
}
