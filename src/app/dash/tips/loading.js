import { HeaderSkeleton, LoadingStatus, RowSkeleton, StatGridSkeleton } from "@/components/Skeleton";

export default function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <LoadingStatus label="Loading tips and goals" />
      <HeaderSkeleton />
      <StatGridSkeleton count={3} />
      <div className="grid grid-cols-1 gap-2">
        <RowSkeleton />
        <RowSkeleton />
        <RowSkeleton />
      </div>
    </div>
  );
}
