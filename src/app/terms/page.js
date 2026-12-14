import { LegalPage, legalMetadata } from "@/components/legal/legal-pages";

export async function generateMetadata({ searchParams }) {
  return legalMetadata("terms", searchParams);
}

export default function TermsPage({ searchParams }) {
  return <LegalPage id="terms" searchParams={searchParams} />;
}
