import { CardSkeleton, HeaderSkeleton, LoadingStatus, RowSkeleton, StatGridSkeleton, TabsSkeleton } from "@/components/Skeleton";
import { msg } from "@/lib/i18n";

export default function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <LoadingStatus label={msg("Loading website")} />
      <HeaderSkeleton action />
      <StatGridSkeleton count={3} />
      <TabsSkeleton count={3} />
      <CardSkeleton />
      <div className="grid grid-cols-1 gap-2">
        <RowSkeleton />
        <RowSkeleton />
      </div>
    </div>
  );
}
