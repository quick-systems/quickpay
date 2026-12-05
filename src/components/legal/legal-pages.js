import { notFound } from "next/navigation";

import LegalDocument from "@/components/legal/LegalDocument";
import { DOCUMENTS, legalDocument, normaliseLanguage } from "@/content/legal-v2";
import { legalPublished } from "@/lib/legal-flag";

async function documentFor(id, searchParams) {
  const query = (await searchParams) ?? {};
  return legalDocument(id, normaliseLanguage(query.lang));
}

export async function publishedLegalMetadata(id, searchParams) {
  const doc = await documentFor(id, searchParams);
  return {
    title: `${doc.title} • quickpay`,
    alternates: { canonical: `/${doc.slug}` },
    ...(doc.status === "DRAFT" ? { robots: { index: false, follow: false } } : {}),
  };
}

export async function PublishedLegalPage({ id, searchParams }) {
  if (!legalPublished()) notFound();
  const doc = await documentFor(id, searchParams);
  return <LegalDocument doc={doc} published cookieVersion={DOCUMENTS.cookies.version} />;
}
