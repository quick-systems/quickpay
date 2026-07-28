/**
 * Violet-tinted skeleton placeholders for content fetches. Showing the shape of
 * what is loading reads as "almost ready" rather than "nothing here".
 */
export function Skeleton({ className = "" }) {
  return <div className={`qp-skeleton ${className}`} />;
}

/** A list-row placeholder matching product / website rows. */
export function RowSkeleton() {
  return (
    <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#0d0a12] p-5">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <Skeleton className="h-10 w-10 rounded-full" />
        <div className="min-w-0 flex-1">
          <Skeleton className="h-3.5 w-40 max-w-full" />
          <Skeleton className="mt-2 h-2.5 w-24" />
        </div>
      </div>
      <Skeleton className="h-6 w-16 rounded-full" />
    </div>
  );
}

/** A card placeholder. */
export function CardSkeleton() {
  return (
    <div className="rounded-2xl border border-white/10 bg-[#0d0a12] p-8">
      <Skeleton className="h-2.5 w-24" />
      <Skeleton className="mt-4 h-7 w-40 max-w-full" />
      <Skeleton className="mt-6 h-24 w-full rounded-xl" />
    </div>
  );
}
