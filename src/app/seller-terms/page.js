import { LegalPage, legalMetadata } from "@/components/legal/legal-pages";

export async function generateMetadata({ searchParams }) {
  return legalMetadata("seller_terms", searchParams);
}

export default function SellerTermsPage({ searchParams }) {
  return <LegalPage id="seller_terms" searchParams={searchParams} />;
}
