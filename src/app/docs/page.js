import Image from "next/image";

import DocsShell from "@/components/docs/DocsShell";
import { DOCS } from "@/content/docs";

// The documentation is English only: kept prerendered, the root layout's language lookup sees no cookies or
// headers here and gives "en".
export const dynamic = "force-static";

export const metadata = {
  title: "Documentation",
  description:
    "Learn how quickpay works: connect Stripe, sell from your website with checkout buttons or inside Discord with the bot, and get paid out automatically.",
};

export default function DocsPage() {
  return (
    <DocsShell
      docs={DOCS}
      name="quickpay"
      accent="#b66dff"
      homeHref="/"
      logo={<Image src="/logo.webp" width={28} height={28} alt="quickpay" />}
    />
  );
}
