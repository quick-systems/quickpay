import { notFound } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { can, requireWorkspace } from "@/lib/workspace";
import { getT } from "@/lib/i18n-server";
import { websiteLabel } from "@/lib/website-name";
import { websiteSubscribers, SUBSCRIBER_PERMISSION } from "@/lib/website-subscription-manage";
import WebsiteSubscribers from "@/components/dash/WebsiteSubscribers";
import { PageHeader } from "@/components/dash/ui";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Subscribers") };
}

// Everyone subscribed to a website's recurring products. Seeing them needs sales.view; cancelling, resuming and
// refunding need the refund permission, checked again by the API.
export default async function WebsiteSubscribersPage({ params }) {
  const workspace = await requireWorkspace("sales.view");
  const t = await getT();
  const { id } = await params;
  const website = await prisma.website.findFirst({
    where: { id: String(id), ownerId: workspace.sellerId },
    select: { id: true, name: true, domain: true, linkOnly: true, buttons: { where: { interval: { not: null } }, select: { currency: true }, take: 1 } },
  });
  if (!website) notFound();

  const data = await websiteSubscribers(website.id, workspace.sellerId);
  const canManage = can(workspace, SUBSCRIBER_PERMISSION);
  const canEdit = can(workspace, "websites.manage");

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        back={canEdit ? { href: `/dash/websites/${website.id}`, label: websiteLabel(website, t) } : { href: "/dash/sales", label: t("Sales") }}
        title={t("Subscribers")}
        description={canEdit ? null : <span className="break-all">{websiteLabel(website, t)}</span>}
      />
      <WebsiteSubscribers
        data={data}
        canManage={canManage}
        defaultCurrency={website.buttons[0]?.currency ?? data.subscribers[0]?.currency ?? "PLN"}
        productsHref={canEdit ? `/dash/websites/${website.id}?tab=buttons` : null}
      />
    </div>
  );
}
