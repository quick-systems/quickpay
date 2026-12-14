import { prisma } from "@/lib/prisma";
import { ACCEPTANCE_DOCUMENTS, DOCUMENTS, currentVersion, documentTitle } from "@/content/legal-v2";

export const LEGAL_APP = "quickpay";
export const SELLER_DOCUMENTS = ["terms", "seller_terms", "dpa"];
export const PRO_DOCUMENTS = ["terms", "seller_terms"];
export const ACCEPTANCE_REQUIRED = "legal_acceptance_required";

export function describeDocument(id) {
  return {
    id,
    version: currentVersion(id),
    title: { pl: documentTitle(id, "pl"), en: documentTitle(id, "en") },
    url: DOCUMENTS[id] ? `/${DOCUMENTS[id].slug}` : null,
  };
}

export async function missingAcceptances(userId, documents) {
  const wanted = documents.filter((id) => ACCEPTANCE_DOCUMENTS.includes(id));
  if (!wanted.length) return [];
  const rows = await prisma.legalAcceptance.findMany({
    where: { userId, app: LEGAL_APP, document: { in: wanted } },
    select: { document: true, version: true },
  });
  return wanted.filter((id) => !rows.some((row) => row.document === id && row.version === currentVersion(id)));
}

export async function reacceptanceNeeded(userId) {
  if (!userId) return [];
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

export async function legalGate(userId, documents) {
  try {
    const missing = await missingAcceptances(userId, documents);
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
