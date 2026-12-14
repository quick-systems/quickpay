import { LegalPage, legalMetadata } from "@/components/legal/legal-pages";

export async function generateMetadata({ searchParams }) {
  return legalMetadata("dpa", searchParams);
}

export default function DpaPage({ searchParams }) {
  return <LegalPage id="dpa" searchParams={searchParams} />;
}
