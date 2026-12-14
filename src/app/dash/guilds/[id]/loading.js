import { LoadingStatus, RowSkeleton, Skeleton, StatGridSkeleton } from "@/components/Skeleton";
import { msg } from "@/lib/i18n";

export default function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <LoadingStatus label={msg("Loading server")} />
      <div className="flex items-center gap-4" aria-hidden="true">
        <Skeleton className="h-14 w-14 rounded-qp-panel" />
        <div className="min-w-0 flex-1">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="mt-2 h-7 w-56 max-w-full" />
          <Skeleton className="mt-2 h-5 w-48 max-w-full rounded-full" />
        </div>
      </div>
      <StatGridSkeleton count={4} />
      <div className="flex gap-4 border-b border-qp-line pb-3" aria-hidden="true">
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-4 w-16" />
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-4 w-16" />
      </div>
      <div className="grid grid-cols-1 gap-2">
        <RowSkeleton />
        <RowSkeleton />
        <RowSkeleton />
      </div>
    </div>
  );
}
