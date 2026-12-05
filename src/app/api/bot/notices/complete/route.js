import { prisma } from "@/lib/prisma";
import { checkBotSecret } from "@/lib/bot-auth";
import { noticeRetryAt } from "@/lib/notices";

export const dynamic = "force-dynamic";

export async function POST(request) {
  if (!checkBotSecret(request)) {
    return Response.json({ error: true, message: "Unauthorized" }, { status: 401 });
  }

  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const noticeId = typeof body?.notice_id === "string" && body.notice_id.length <= 64 ? body.notice_id : null;
  if (!noticeId) return Response.json({ error: true, message: "notice_id required" }, { status: 400 });

  const failed = body.failed;
  if (failed !== undefined && failed !== null && typeof failed !== "string" && typeof failed !== "boolean") {
    return Response.json({ error: true, message: "failed must be a string" }, { status: 400 });
  }

  const notice = await prisma.userNotice.findUnique({
    where: { id: noticeId },
    select: { id: true, sentAt: true, attempts: true },
  });
  if (!notice) return Response.json({ error: true, message: "Unknown notice" }, { status: 404 });
  if (notice.sentAt) return Response.json({ error: false, sent: true });

  const now = new Date();
  if (failed === true || (typeof failed === "string" && failed)) {
    await prisma.userNotice.updateMany({
      where: { id: noticeId, sentAt: null, attempts: notice.attempts },
      data: { attempts: notice.attempts + 1, nextAttemptAt: noticeRetryAt(notice.attempts, now) },
    });
    return Response.json({ error: false, retry: true });
  }

  await prisma.userNotice.updateMany({
    where: { id: noticeId, sentAt: null },
    data: { sentAt: now },
  });
  return Response.json({ error: false, sent: true });
}
