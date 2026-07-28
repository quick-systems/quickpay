import LegalPage from "@/components/LegalPage";
import { terms } from "@/content/terms";

export const metadata = {
  title: "Terms of service • quickpay",
};

export default function TermsPage() {
  return (
    <LegalPage
      eyebrow="TERMS OF SERVICE"
      title="Terms of service"
      subtitle="Providing services electronically, based on Polish law."
      blocks={terms}
    />
  );
}
