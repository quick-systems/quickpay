import { getSession } from "@/lib/session";
import { exportAccountData } from "@/lib/account-deletion";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session?.user?.id) return new Response("Not signed in", { status: 401 });

  const exported = await exportAccountData(session.user.id);
  if (!exported) return new Response("Not signed in", { status: 401 });

  const data = {
    exportedAt: new Date().toISOString(),
    scope: "quickpay and quickshop share one account, so this file covers both.",
    ...exported,
  };

  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": 'attachment; filename="quickpay-data.json"',
      "Cache-Control": "no-store",
    },
  });
}
