import LegalPage from "@/components/LegalPage";
import { PublishedLegalPage, publishedLegalMetadata } from "@/components/legal/legal-pages";
import { terms } from "@/content/terms";
import { legalPublished } from "@/lib/legal-flag";

export async function generateMetadata({ searchParams }) {
  if (legalPublished()) return publishedLegalMetadata("terms", searchParams);
  return {
    title: "Terms of service • quickpay",
  };
}

export default function TermsPage({ searchParams }) {
  if (legalPublished()) return <PublishedLegalPage id="terms" searchParams={searchParams} />;
  return (
    <LegalPage
      eyebrow="TERMS OF SERVICE"
      title="Terms of service"
      subtitle="Providing services electronically, based on Polish law."
      blocks={terms}
    />
  );
}
