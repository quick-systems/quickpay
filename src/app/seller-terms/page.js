import { notFound } from "next/navigation";

import { PublishedLegalPage, publishedLegalMetadata } from "@/components/legal/legal-pages";
import { legalPublished } from "@/lib/legal-flag";

export async function generateMetadata({ searchParams }) {
  if (!legalPublished()) notFound();
  return publishedLegalMetadata("seller_terms", searchParams);
}

export default function SellerTermsPage({ searchParams }) {
  return <PublishedLegalPage id="seller_terms" searchParams={searchParams} />;
}
