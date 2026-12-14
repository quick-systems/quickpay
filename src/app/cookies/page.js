import { LegalPage, legalMetadata } from "@/components/legal/legal-pages";

export async function generateMetadata({ searchParams }) {
  return legalMetadata("cookies", searchParams);
}

export default function CookiesPage({ searchParams }) {
  return <LegalPage id="cookies" searchParams={searchParams} />;
}
