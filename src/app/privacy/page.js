import LegalPage from "@/components/LegalPage";
import { privacy } from "@/content/privacy";

export const metadata = {
  title: "Privacy policy • quickpay",
};

export default function PrivacyPage() {
  return (
    <LegalPage
      eyebrow="PRIVACY POLICY"
      title="Privacy policy"
      subtitle="What data quickpay collects, why, and how long it is kept."
      blocks={privacy}
    />
  );
}
