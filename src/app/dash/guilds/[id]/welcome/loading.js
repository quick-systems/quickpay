import { LoadingStatus, Skeleton, WizardSkeleton } from "@/components/Skeleton";
import { msg } from "@/lib/i18n";

export default function Loading() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8">
      <LoadingStatus label={msg("Loading server setup")} />
      <div className="flex items-center gap-4" aria-hidden="true">
        <Skeleton className="h-14 w-14 rounded-qp-panel" />
        <div className="min-w-0 flex-1">
          <Skeleton className="h-2.5 w-20" />
          <Skeleton className="mt-2 h-7 w-64 max-w-full" />
          <Skeleton className="mt-2 h-3.5 w-80 max-w-full" />
        </div>
      </div>
      <WizardSkeleton steps={5} aside={false} />
    </div>
  );
}
