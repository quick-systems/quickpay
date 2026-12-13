import { HeaderSkeleton, LoadingStatus, WizardSkeleton } from "@/components/Skeleton";
import { msg } from "@/lib/i18n";

export default function Loading() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8">
      <LoadingStatus label={msg("Loading website setup")} />
      <HeaderSkeleton />
      <WizardSkeleton steps={4} />
    </div>
  );
}
