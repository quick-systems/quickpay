import { HeaderSkeleton, LoadingStatus, Skeleton, StatGridSkeleton, TableSkeleton } from "@/components/Skeleton";
import { msg } from "@/lib/i18n";

export default function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <LoadingStatus label={msg("Loading sales")} />
      <HeaderSkeleton action />
      <StatGridSkeleton count={3} />

      <div className="flex flex-col gap-3" aria-hidden="true">
        <Skeleton className="h-10 w-full rounded-qp-control" />
        <Skeleton className="h-8 w-72 max-w-full rounded-qp-control" />
      </div>

      <TableSkeleton rows={7} />
    </div>
  );
}
