import { HeaderSkeleton, LoadingStatus, RowSkeleton, Skeleton } from "@/components/Skeleton";
import { msg } from "@/lib/i18n";

export default function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <LoadingStatus label={msg("Loading your overview")} />
      <HeaderSkeleton action />
      <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_360px]" aria-hidden="true">
        <div className="flex min-w-0 flex-col gap-4 sm:gap-6">
          <div className="rounded-qp-panel border border-qp-line bg-qp-surface p-4 sm:p-6">
            <Skeleton className="h-3 w-40" />
            <Skeleton className="mt-3 h-11 w-52" />
            <Skeleton className="mt-6 h-28 w-full rounded-qp-control lg:h-40" />
            <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-2">
            <RowSkeleton />
            <RowSkeleton />
            <RowSkeleton />
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <RowSkeleton />
          <RowSkeleton />
          <RowSkeleton />
        </div>
      </div>
    </div>
  );
}
