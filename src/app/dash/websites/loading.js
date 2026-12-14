import { HeaderSkeleton, LoadingStatus, Skeleton } from "@/components/Skeleton";
import { msg } from "@/lib/i18n";

export default function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <LoadingStatus label={msg("Loading websites")} />
      <HeaderSkeleton action />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" aria-hidden="true">
        {[0, 1].map((key) => (
          <div key={key} className="rounded-qp-panel border border-qp-line bg-qp-surface p-5">
            <div className="flex justify-between gap-3">
              <Skeleton className="h-4 w-44 max-w-full" />
              <Skeleton className="h-5 w-14 rounded-full" />
            </div>
            <div className="mt-5 grid grid-cols-3 gap-3">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
            <Skeleton className="mt-5 h-3 w-full" />
          </div>
        ))}
      </div>
    </div>
  );
}
