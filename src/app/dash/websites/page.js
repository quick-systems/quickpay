import Link from "next/link";

import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";

export default async function WebsitesPage() {
  const user = await requireUser();

  const websites = await prisma.website.findMany({
    where: { ownerId: user.id },
    orderBy: { domain: "asc" },
    select: { id: true, domain: true, _count: { select: { buttons: true } } },
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs tracking-[0.3em] text-[#b66dff]">WEBSITES</p>
          <h1 className="mt-3 text-3xl font-black text-white">Sell from your own site</h1>
        </div>
        <Link
          href="/dash/websites/new"
          className="rounded-xl bg-[#611aa8] px-4 py-2.5 text-sm font-bold text-white duration-200 hover:bg-[#7a2bcc]"
        >
          Add website
        </Link>
      </div>

      <div className="grid gap-2">
        {websites.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/10 px-6 py-14 text-center">
            <p className="text-sm font-medium text-white/40">No websites yet.</p>
            <p className="mx-auto mt-2 max-w-sm text-sm font-medium text-white/25">
              Add a domain, create a checkout button, then paste one snippet into your page.
            </p>
          </div>
        ) : (
          websites.map((website) => (
            <Link
              key={website.id}
              href={`/dash/websites/${website.id}`}
              className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#0d0a12] p-5 duration-200 hover:border-[#b66dff]/40"
            >
              <div className="min-w-0">
                <p className="truncate font-bold text-white">{website.domain}</p>
                <p className="mt-1 text-xs font-medium text-white/30">
                  {website._count.buttons} checkout button{website._count.buttons === 1 ? "" : "s"}
                </p>
              </div>
              <span className="text-sm font-bold text-white/40">Manage</span>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}
