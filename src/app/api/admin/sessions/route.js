import { adminAudit, adminSession, clearCookieHeaders, endAllSessions, isAdminConfigured } from "@/lib/admin-auth";
import { clientIp, networkKey } from "@/lib/rate-limit";
import { sameOrigin } from "@/lib/same-origin";

export const dynamic = "force-dynamic";

// Ends every admin session, this one included: for a cookie that may have been copied, or a shared computer left
// signed in. Everyone, the caller too, logs in again with the password.
export async function DELETE(request) {
  if (!isAdminConfigured()) return Response.json({ error: true, message: "Not found" }, { status: 404 });
  if (!sameOrigin(request)) return Response.json({ error: true, message: "Cross-site request blocked" }, { status: 403 });
  const session = await adminSession();
  if (!session) return Response.json({ error: true, message: "Not found" }, { status: 404 });

  let ended;
  try {
    ended = await endAllSessions();
  } catch (error) {
    console.error("ending admin sessions failed:", error?.code || error?.message || error);
    return Response.json({ error: true, message: "Could not end the sessions. Try again." }, { status: 503 });
  }
  adminAudit("sessions_ended", { network: networkKey(clientIp(request)), session: session.tag, ended });
  const response = Response.json({ error: false, ended });
  for (const header of clearCookieHeaders()) response.headers.append("Set-Cookie", header);
  return response;
}
