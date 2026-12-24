import { CardSkeleton, HeaderSkeleton, LoadingStatus } from "@/components/Skeleton";
import { msg } from "@/lib/i18n";

export default function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <LoadingStatus label={msg("Loading your account")} />
      <HeaderSkeleton />
      <CardSkeleton />
      <CardSkeleton />
    </div>
  );
}
