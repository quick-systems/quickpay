import { notFound } from "next/navigation";

import { PublishedLegalPage, publishedLegalMetadata } from "@/components/legal/legal-pages";
import { legalPublished } from "@/lib/legal-flag";

export async function generateMetadata({ searchParams }) {
  if (!legalPublished()) notFound();
  return publishedLegalMetadata("cookies", searchParams);
}

export default function CookiesPage({ searchParams }) {
  return <PublishedLegalPage id="cookies" searchParams={searchParams} />;
}
