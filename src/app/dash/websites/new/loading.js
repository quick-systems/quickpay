import { HeaderSkeleton, LoadingStatus, WizardSkeleton } from "@/components/Skeleton";
import { msg } from "@/lib/i18n";

export default function Loading() {
  return (
    <div className="flex w-full flex-col gap-6">
      <LoadingStatus label={msg("Loading website setup")} />
      <HeaderSkeleton />
      <WizardSkeleton steps={4} />
    </div>
  );
}
