import { Skeleton, RowSkeleton } from "@/components/Skeleton";

export default function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Skeleton className="h-3 w-20" />
          <Skeleton className="mt-3 h-9 w-56 max-w-full" />
        </div>
        <Skeleton className="h-9 w-28 rounded-xl" />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-[#0d0a12] p-6">
          <Skeleton className="h-2.5 w-20" />
          <Skeleton className="mt-4 h-8 w-16" />
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#0d0a12] p-6">
          <Skeleton className="h-2.5 w-24" />
          <Skeleton className="mt-4 h-8 w-24" />
        </div>
      </div>

      <div className="grid gap-2">
        <RowSkeleton />
        <RowSkeleton />
        <RowSkeleton />
        <RowSkeleton />
      </div>
    </div>
  );
}
