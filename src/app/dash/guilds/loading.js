import { HeaderSkeleton, LoadingStatus, RowSkeleton } from "@/components/Skeleton";
import { msg } from "@/lib/i18n";

export default function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <LoadingStatus label={msg("Loading your servers")} />
      <HeaderSkeleton action />
      <div className="grid grid-cols-1 gap-2">
        <RowSkeleton />
        <RowSkeleton />
        <RowSkeleton />
        <RowSkeleton />
      </div>
    </div>
  );
}
