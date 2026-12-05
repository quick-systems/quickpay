import { HeaderSkeleton, LoadingStatus, Skeleton, StatGridSkeleton, TableSkeleton } from "@/components/Skeleton";

export default function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <LoadingStatus label="Loading sales" />
      <HeaderSkeleton action />
      <StatGridSkeleton count={3} />

      <div className="flex flex-col gap-3" aria-hidden="true">
        <Skeleton className="h-10 w-full rounded-xl" />
        <Skeleton className="h-8 w-72 max-w-full rounded-xl" />
      </div>

      <TableSkeleton rows={7} />
    </div>
  );
}
