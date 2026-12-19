import { prisma } from "@/lib/prisma";
import { apiWorkspace, can } from "@/lib/workspace";
import { fileCsv, fileName } from "@/lib/scheduled-exports";

export const dynamic = "force-dynamic";

/** Downloads a scheduled export: decrypted and decompressed here, never stored or cached elsewhere. */
export async function GET(_request, { params }) {
  const workspace = await apiWorkspace("sales.export");
  if (workspace.response) return new Response(workspace.response.status === 401 ? "Not signed in" : "Not allowed", { status: workspace.response.status });
  const { id } = await params;
  const file = await prisma.exportFile.findFirst({
    where: { id: String(id), sellerId: workspace.sellerId },
    select: { id: true, kind: true, status: true, content: true, expiresAt: true, periodStart: true, periodEnd: true, schedule: { select: { timezone: true } } },
  });
  if (!file) return new Response("Unknown export", { status: 404 });
  if (file.kind === "affiliate_referrals" && !can(workspace.role, "affiliates.view")) return new Response("Not allowed", { status: 403 });
  const csv = fileCsv(file);
  if (csv === null) return new Response("This export is not available any more", { status: 410 });
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${fileName(file, file.schedule?.timezone)}"`,
      "Cache-Control": "no-store",
    },
  });
}
