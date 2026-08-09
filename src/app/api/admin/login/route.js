import { checkPassword, isAdminConfigured, sessionCookie } from "@/lib/admin-auth";
import { rateLimit, clientIp, tooManyRequests } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(request) {
  if (!isAdminConfigured()) {
    return Response.json({ error: true, message: "Not found" }, { status: 404 });
  }

  const limit = await rateLimit(`admin-login:${clientIp(request)}`, {
    limit: 5,
    windowMs: 60_000,
  });
  if (!limit.ok) return tooManyRequests(limit.retryAfter);

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: true, message: "Body must be JSON" }, { status: 400 });
  }

  if (!checkPassword(body?.password)) {
    // Deliberately vague, and identical whether or not a password was supplied.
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

/** Sign out: clear the cookie. */
export async function DELETE() {
  const response = Response.json({ error: false });
  response.headers.append("Set-Cookie", "qp_admin=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax");
  return response;
}
