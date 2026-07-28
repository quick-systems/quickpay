import { Skeleton, RowSkeleton, CardSkeleton } from "@/components/Skeleton";

export default function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <Skeleton className="h-3 w-24" />
        <Skeleton className="mt-3 h-9 w-64 max-w-full" />
      </div>
      <CardSkeleton />
      <div className="grid gap-2">
        <RowSkeleton />
        <RowSkeleton />
      </div>
    </div>
  );
}
