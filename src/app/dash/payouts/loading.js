import { CardSkeleton, HeaderSkeleton, LoadingStatus, StatGridSkeleton } from "@/components/Skeleton";

export default function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <LoadingStatus label="Loading payouts" />
      <HeaderSkeleton />
      <CardSkeleton />
      <StatGridSkeleton count={2} />
    </div>
  );
}
