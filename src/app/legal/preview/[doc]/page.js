import { notFound } from "next/navigation";

import LegalDocument from "@/components/legal/LegalDocument";
import { documentIdForSlug, legalDocument, normaliseLanguage } from "@/content/legal-v2";
import { canPreviewLegal } from "@/lib/legal";
import { legalPublished } from "@/lib/legal-flag";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Legal preview",
  robots: { index: false, follow: false },
};

export default async function LegalPreviewPage({ params, searchParams }) {
  const { doc: slug } = await params;
  const id = documentIdForSlug(slug);
  if (!id) notFound();

  const session = await getSession();
  if (!(await canPreviewLegal(session?.user?.id))) notFound();

  const { lang } = await searchParams;
  return <LegalDocument doc={legalDocument(id, normaliseLanguage(lang))} published={legalPublished()} preview />;
}
