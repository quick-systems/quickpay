import { LegalPage, legalMetadata } from "@/components/legal/legal-pages";

export async function generateMetadata({ searchParams }) {
  return legalMetadata("privacy", searchParams);
}

export default function PrivacyPage({ searchParams }) {
  return <LegalPage id="privacy" searchParams={searchParams} />;
}
