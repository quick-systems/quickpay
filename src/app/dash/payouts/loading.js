import { CardSkeleton, HeaderSkeleton, LoadingStatus, StatGridSkeleton } from "@/components/Skeleton";
import { msg } from "@/lib/i18n";

export default function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <LoadingStatus label={msg("Loading payouts")} />
      <HeaderSkeleton />
      <CardSkeleton />
      <StatGridSkeleton count={2} />
    </div>
  );
}
