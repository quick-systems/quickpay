import { redirect } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { requireWorkspace, workspaceSeller } from "@/lib/workspace";
import PopupThemeEditor from "@/components/personalise/PopupThemeEditor";
import { PageHeader } from "@/components/dash/ui";
import { getT } from "@/lib/i18n-server";
import { websiteLabel } from "@/lib/website-name";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Checkout popup design") };
}

export default async function PopupDesignPage({ params }) {
  const workspace = await requireWorkspace("websites.manage");
  // The seller whose websites these are: the signed-in user, or the owner of the team they work in.
  const user = await workspaceSeller(workspace);
  const t = await getT();
  const { id } = await params;
  const website = await prisma.website.findFirst({
    where: { id, ownerId: user.id },
    select: { id: true, domain: true, name: true, buttons: { orderBy: { createdAt: "asc" }, take: 1, select: { name: true, price: true, currency: true } } },
  });
  if (!website) redirect("/dash/websites");
  const first = website.buttons[0];
  const sample = first ? { name: first.name, price: Number(first.price), currency: first.currency } : { name: "VIP rank", price: 9.99, currency: "EUR" };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        back={{ href: `/dash/websites/${website.id}`, label: websiteLabel(website, t) }}
        title={t("Checkout popup design")}
        description={t("Change how the payment popup looks on your site. The amount, currency and recipient always come from quickpay and Stripe.")}
      />
      <PopupThemeEditor websiteId={website.id} domain={website.domain} sample={sample} />
    </div>
  );
}
