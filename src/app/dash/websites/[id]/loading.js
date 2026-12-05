import { CardSkeleton, HeaderSkeleton, LoadingStatus, RowSkeleton, StatGridSkeleton } from "@/components/Skeleton";

export default function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <LoadingStatus label="Loading website" />
      <HeaderSkeleton action />
      <StatGridSkeleton count={3} />
      <div className="grid gap-2">
        <RowSkeleton />
        <RowSkeleton />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <CardSkeleton />
        <CardSkeleton />
      </div>
    </div>
  );
}
