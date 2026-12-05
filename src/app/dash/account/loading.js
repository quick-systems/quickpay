import { CardSkeleton, HeaderSkeleton, LoadingStatus } from "@/components/Skeleton";

export default function Loading() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <LoadingStatus label="Loading your account" />
      <HeaderSkeleton />
      <CardSkeleton />
      <CardSkeleton />
    </div>
  );
}
