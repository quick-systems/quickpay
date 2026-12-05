import { notFound } from "next/navigation";

import { PublishedLegalPage, publishedLegalMetadata } from "@/components/legal/legal-pages";
import { legalPublished } from "@/lib/legal-flag";

export async function generateMetadata({ searchParams }) {
  if (!legalPublished()) notFound();
  return publishedLegalMetadata("dpa", searchParams);
}

export default function DpaPage({ searchParams }) {
  return <PublishedLegalPage id="dpa" searchParams={searchParams} />;
}
