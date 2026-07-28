import Link from "next/link";
import { redirect } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { getBaseUrl } from "@/lib/stripe";
import WebsiteButtons from "@/components/dash/WebsiteButtons";
import WebsiteSettings from "@/components/dash/WebsiteSettings";
import WebsiteWebhook from "@/components/dash/WebsiteWebhook";

export default async function WebsitePage({ params }) {
  const user = await requireUser();
  const { id } = await params;

  const website = await prisma.website.findFirst({
    where: { id, ownerId: user.id },
    select: {
      id: true,
      domain: true,
      webhookUrl: true,
      webhookSecret: true,
      buttons: {
        orderBy: { createdAt: "asc" },
        select: { id: true, name: true, price: true, currency: true },
      },
    },
  });

  if (!website) redirect("/dash/websites");

  const buttons = website.buttons.map((button) => ({ ...button, price: Number(button.price) }));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">WEBSITE</p>
          <h1 className="mt-3 truncate text-3xl font-black text-white">{website.domain}</h1>
        </div>
        <Link
          href="/dash/websites"
          className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm font-bold text-white/80 duration-200 hover:border-[#b66dff]/40 hover:text-white"
        >
          All websites
        </Link>
      </div>

      {!user.stripeAccountId && (
        <Link
          href="/dash/payouts"
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#b66dff]/40 bg-[#0d0a12] p-6 duration-200 hover:border-[#b66dff]"
        >
          <div>
            <p className="font-bold text-white">Connect Stripe before you embed</p>
            <p className="mt-1 text-sm font-medium text-white/50">
              Buttons render as disabled until payments can reach your account.
            </p>
          </div>
          <span className="text-sm font-bold text-[#b66dff]">Set up payouts</span>
        </Link>
      )}

      <WebsiteButtons websiteId={website.id} buttons={buttons} origin={getBaseUrl()} />

      <WebsiteSettings websiteId={website.id} initialDomain={website.domain} />

      <WebsiteWebhook
        websiteId={website.id}
        initialUrl={website.webhookUrl || ""}
        secret={website.webhookSecret || ""}
      />
    </div>
  );
}
