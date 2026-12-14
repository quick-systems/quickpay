import LegalDocument from "@/components/legal/LegalDocument";
import { legalDocument, normaliseLanguage } from "@/content/legal-v2";
import { assertLegalDocumentsFinal } from "@/lib/legal-release";

assertLegalDocumentsFinal();

async function documentFor(id, searchParams) {
  const query = (await searchParams) ?? {};
  return legalDocument(id, normaliseLanguage(query.lang));
}

export async function legalMetadata(id, searchParams) {
  const doc = await documentFor(id, searchParams);
  return {
    // absolute: the root layout template would add " - quickpay" a second time.
    title: { absolute: `${doc.title} • quickpay` },
    alternates: { canonical: `/${doc.slug}` },
  };
}

export async function LegalPage({ id, searchParams }) {
  return <LegalDocument doc={await documentFor(id, searchParams)} />;
}
