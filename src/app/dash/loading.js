import { HeaderSkeleton, LoadingStatus, RowSkeleton, Skeleton, StatGridSkeleton } from "@/components/Skeleton";
import { msg } from "@/lib/i18n";

export default function Loading() {
  return (
    <div className="flex flex-col gap-8">
      <LoadingStatus label={msg("Loading your overview")} />
      <HeaderSkeleton action />
      <StatGridSkeleton count={4} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <div className="rounded-qp-panel border border-qp-line bg-qp-surface p-6 lg:col-span-3" aria-hidden="true">
          <Skeleton className="h-2.5 w-32" />
          <Skeleton className="mt-3 h-8 w-40" />
          <Skeleton className="mt-8 h-24 w-full rounded-qp-control" />
        </div>
        <div className="grid grid-cols-1 gap-2 lg:col-span-2">
          <RowSkeleton />
          <RowSkeleton />
          <RowSkeleton />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <div className="grid grid-cols-1 gap-2">
          <RowSkeleton />
          <RowSkeleton />
        </div>
        <div className="grid grid-cols-1 gap-2">
          <RowSkeleton />
          <RowSkeleton />
        </div>
      </div>
    </div>
  );
}
