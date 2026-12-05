import { prisma } from "@/lib/prisma";
import { ACCEPTANCE_DOCUMENTS, currentVersion, documentTitle } from "@/content/legal-v2";
import { legalPath, legalPublished } from "@/lib/legal-flag";

export { legalPath, legalPublished };

export const LEGAL_APP = "quickpay";
export const SELLER_DOCUMENTS = ["terms", "seller_terms", "dpa"];
export const PRO_DOCUMENTS = ["terms", "seller_terms"];
export const ACCEPTANCE_REQUIRED = "legal_acceptance_required";

export function describeDocument(id) {
  return {
    id,
    version: currentVersion(id),
    title: { pl: documentTitle(id, "pl"), en: documentTitle(id, "en") },
    url: legalPath(id, true),
  };
}

export async function missingAcceptances(userId, documents, env = process.env) {
  if (!legalPublished(env)) return [];
  const wanted = documents.filter((id) => ACCEPTANCE_DOCUMENTS.includes(id));
  if (!wanted.length) return [];
  const rows = await prisma.legalAcceptance.findMany({
    where: { userId, app: LEGAL_APP, document: { in: wanted } },
    select: { document: true, version: true },
  });
  return wanted.filter((id) => !rows.some((row) => row.document === id && row.version === currentVersion(id)));
}

export async function reacceptanceNeeded(userId, env = process.env) {
  if (!userId || !legalPublished(env)) return [];
  try {
    const rows = await prisma.legalAcceptance.findMany({
      where: { userId, app: LEGAL_APP, document: { in: SELLER_DOCUMENTS } },
      select: { document: true, version: true },
    });
    return SELLER_DOCUMENTS.filter(
      (id) => rows.some((row) => row.document === id) && !rows.some((row) => row.document === id && row.version === currentVersion(id))
    ).map(describeDocument);
  } catch (error) {
    console.error("legal re-acceptance check failed:", error?.message || error);
    return [];
  }
}

export function acceptanceRequired(missing) {
  return Response.json(
    {
      error: true,
      message: "Accept the current terms to continue.",
      code: ACCEPTANCE_REQUIRED,
      documents: missing.map(describeDocument),
    },
    { status: 409 }
  );
}

export async function legalGate(userId, documents, env = process.env) {
  if (!legalPublished(env)) return null;
  try {
    const missing = await missingAcceptances(userId, documents, env);
    return missing.length ? acceptanceRequired(missing) : null;
  } catch (error) {
    console.error("legal acceptance check failed:", error?.message || error);
    return Response.json({ error: true, message: "Could not check the accepted terms. Try again." }, { status: 503 });
  }
}

export async function recordAcceptances(userId, documents) {
  await prisma.legalAcceptance.createMany({
    data: documents.map((id) => ({ userId, app: LEGAL_APP, document: id, version: currentVersion(id) })),
    skipDuplicates: true,
  });
}

export async function canPreviewLegal(userId, env = process.env) {
  if (env?.NODE_ENV === "development") return true;
  if (!userId) return false;
  const allowed = String(env?.LEGAL_PREVIEW_USER_IDS ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter((value) => /^\d{15,25}$/.test(value));
  if (!allowed.length) return false;
  try {
    const accounts = await prisma.account.findMany({
      where: { userId, provider: "discord" },
      select: { providerAccountId: true },
    });
    return accounts.some((account) => allowed.includes(account.providerAccountId));
  } catch (error) {
    console.error("legal preview check failed:", error?.message || error);
    return false;
  }
}
