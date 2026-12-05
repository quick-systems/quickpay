import LegalPage from "@/components/LegalPage";
import { PublishedLegalPage, publishedLegalMetadata } from "@/components/legal/legal-pages";
import { privacy } from "@/content/privacy";
import { legalPublished } from "@/lib/legal-flag";

export async function generateMetadata({ searchParams }) {
  if (legalPublished()) return publishedLegalMetadata("privacy", searchParams);
  return {
    title: "Privacy policy • quickpay",
  };
}

export default function PrivacyPage({ searchParams }) {
  if (legalPublished()) return <PublishedLegalPage id="privacy" searchParams={searchParams} />;
  return (
    <LegalPage
      eyebrow="PRIVACY POLICY"
      title="Privacy policy"
      subtitle="What data quickpay collects, why, and how long it is kept."
      blocks={privacy}
    />
  );
}
