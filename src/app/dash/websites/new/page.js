import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { chargesEnabled } from "@/lib/guilds";
import NewWebsiteFlow from "@/components/dash/NewWebsiteFlow";

export const dynamic = "force-dynamic";

export const metadata = { title: "Add a website" };

export default async function NewWebsitePage() {
  const user = await requireUser();
  const [ready, websites] = await Promise.all([
    chargesEnabled(user.stripeAccountId),
    prisma.website.count({ where: { ownerId: user.id } }),
  ]);

  return <NewWebsiteFlow stripe={ready ? "ready" : user.stripeAccountId ? "incomplete" : "disconnected"} first={websites === 0} />;
}
