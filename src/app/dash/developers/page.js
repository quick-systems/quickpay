import Link from "next/link";

import { prisma } from "@/lib/prisma";
import { requireOwnWorkspace } from "@/lib/workspace";
import { getT } from "@/lib/i18n-server";
import { PLAN_FIELDS, featureCheck, quickpayLimits } from "@/lib/plan-features";
import { API_RATE_LIMIT, API_SCOPES, ROTATION_OVERLAP_MS } from "@/lib/api-keys";
import { keyUsage, listApiKeys, USAGE_DAYS } from "@/lib/api-key-admin";
import DeveloperKeys from "@/components/dash/DeveloperKeys";
import SetupStart from "@/components/dash/setup/SetupStart";
import { PageHeader, linkButtonClass } from "@/components/dash/ui";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Developers") };
}

// API keys are the owner's alone: a key reads the whole account's sales, so team members never see or make one.
export default async function DevelopersPage() {
  const user = await requireOwnWorkspace();
  const t = await getT();
  const seller = await prisma.user.findUnique({ where: { id: user.id }, select: { id: true, ...PLAN_FIELDS } });
  const [keys, usage] = await Promise.all([listApiKeys(prisma, { sellerId: user.id }), keyUsage(prisma, { sellerId: user.id })]);
  const access = featureCheck(seller, "apiAccess");
  const limit = quickpayLimits(seller).apiKeys;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("Developers")}
        description={t("Read your sales, products and subscriptions from your own systems.")}
        actions={
          <>
            <Link href="/docs#api" className={linkButtonClass}>
              {t("API docs")}
            </Link>
            {access.allowed && keys.filter((key) => key.state === "active").length < limit && <SetupStart flow="key">{t("Create key")}</SetupStart>}
          </>
        }
      />
      <DeveloperKeys
        initialKeys={JSON.parse(JSON.stringify(keys))}
        usage={usage}
        scopes={[...API_SCOPES]}
        allowed={access.allowed}
        upgradeName={access.upgrade?.name ?? null}
        limit={limit}
        rateLimit={API_RATE_LIMIT}
        overlapHours={ROTATION_OVERLAP_MS / 3_600_000}
        usageDays={USAGE_DAYS}
      />
    </div>
  );
}
