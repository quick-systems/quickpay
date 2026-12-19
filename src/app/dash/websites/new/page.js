import { prisma } from "@/lib/prisma";
import { requireOwnWorkspace } from "@/lib/workspace";
import { chargesEnabled } from "@/lib/guilds";
import NewWebsiteFlow from "@/components/dash/NewWebsiteFlow";
import { getT } from "@/lib/i18n-server";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Add a website") };
}

export default async function NewWebsitePage() {
  const user = await requireOwnWorkspace();
  const [ready, websites] = await Promise.all([
    chargesEnabled(user.stripeAccountId),
    prisma.website.count({ where: { ownerId: user.id } }),
  ]);

  return <NewWebsiteFlow stripe={ready ? "ready" : user.stripeAccountId ? "incomplete" : "disconnected"} first={websites === 0} />;
}
