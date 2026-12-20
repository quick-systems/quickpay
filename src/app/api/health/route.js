import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const TIMEOUT_MS = 2000;
// status.kotelek.dev checks this from the visitor's browser between its scheduled runs.
const HEADERS = { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "https://status.kotelek.dev" };

function withTimeout(promise, ms) {
  let timer;
  const expired = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("database check timed out")), ms);
  });
  return Promise.race([promise, expired]).finally(() => clearTimeout(timer));
}

export async function GET() {
  try {
    await withTimeout(prisma.$queryRaw`SELECT 1`, TIMEOUT_MS);
    return Response.json({ status: "ok" }, { headers: HEADERS });
  } catch (error) {
    console.error(`health check failed: ${error?.code || error?.name || "error"}`);
    return Response.json({ status: "degraded" }, { status: 503, headers: HEADERS });
  }
}
