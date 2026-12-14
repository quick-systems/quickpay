import Translated from "@/components/i18n/Translated";
import { msg } from "@/lib/i18n";

export function Skeleton({ className = "" }) {
  return <div className={`qp-skeleton ${className}`} aria-hidden="true" />;
}

export function RowSkeleton() {
  return (
    <div className="flex items-center justify-between gap-4 rounded-qp-panel border border-white/10 bg-qp-surface p-5" aria-hidden="true">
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

export function CardSkeleton() {
  return (
    <div className="rounded-qp-panel border border-white/10 bg-qp-surface p-5 sm:p-8" aria-hidden="true">
      <Skeleton className="h-2.5 w-24" />
      <Skeleton className="mt-4 h-7 w-40 max-w-full" />
      <Skeleton className="mt-6 h-24 w-full rounded-qp-control" />
    </div>
  );
}

export function HeaderSkeleton({ action = false, description = true }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4" aria-hidden="true">
      <div className="min-w-0 flex-1">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="mt-3 h-8 w-64 max-w-full" />
        {description && <Skeleton className="mt-3 h-3.5 w-96 max-w-full" />}
      </div>
      {action && <Skeleton className="h-10 w-32 rounded-qp-control" />}
    </div>
  );
}

export function StatGridSkeleton({ count = 4 }) {
  const cols = { 2: "sm:grid-cols-2", 3: "sm:grid-cols-3", 4: "sm:grid-cols-2 lg:grid-cols-4" }[count] ?? "sm:grid-cols-2";
  return (
    <div className={`grid grid-cols-1 gap-px overflow-hidden rounded-qp-panel border border-white/10 bg-white/10 ${cols}`} aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="bg-qp-surface px-5 py-5 sm:px-6">
          <Skeleton className="h-2.5 w-24" />
          <Skeleton className="mt-3 h-7 w-28" />
          <Skeleton className="mt-3 h-4 w-36 rounded-full" />
        </div>
      ))}
    </div>
  );
}

export function TableSkeleton({ rows = 6, columns = 5 }) {
  return (
    <div className="rounded-qp-panel border border-white/10 bg-qp-surface" aria-hidden="true">
      <div className="flex gap-6 border-b border-white/10 px-4 py-3.5">
        {Array.from({ length: columns }, (_, index) => (
          <Skeleton key={index} className={`h-2.5 ${index === 0 ? "w-24" : "w-16"} ${index === columns - 1 ? "ml-auto" : ""}`} />
        ))}
      </div>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className={`flex items-center gap-6 px-4 py-4 ${index < rows - 1 ? "border-b border-white/5" : ""}`}>
          <div className="min-w-0 flex-1">
            <Skeleton className="h-3.5 w-48 max-w-full" />
            <Skeleton className="mt-2 h-2.5 w-28" />
          </div>
          <Skeleton className="hidden h-3 w-32 sm:block" />
          <Skeleton className="hidden h-3 w-16 md:block" />
          <Skeleton className="h-5 w-20 rounded-full" />
          <Skeleton className="h-3.5 w-16" />
        </div>
      ))}
    </div>
  );
}

export function LoadingStatus({ label = msg("Loading") }) {
  return (
    <p role="status" className="sr-only">
      <Translated text={label} />
    </p>
  );
}

export function TabsSkeleton({ count = 3 }) {
  return (
    <div className="flex gap-5 border-b border-white/10 pb-3" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <Skeleton key={index} className={`h-4 ${index === 0 ? "w-20" : "w-16"}`} />
      ))}
    </div>
  );
}

export function WizardSkeleton({ steps = 4, aside = true }) {
  return (
    <div className={`grid grid-cols-1 gap-8 ${aside ? "lg:grid-cols-[minmax(0,1fr)_320px]" : ""}`} aria-hidden="true">
      <div className="flex flex-col gap-5">
        <div className="flex gap-1.5">
          {Array.from({ length: steps }, (_, index) => (
            <Skeleton key={index} className="h-1 flex-1 rounded-full" />
          ))}
        </div>
        <div className="rounded-qp-panel border border-white/10 bg-qp-surface p-5 sm:p-8">
          <Skeleton className="h-6 w-64 max-w-full" />
          <Skeleton className="mt-3 h-3.5 w-80 max-w-full" />
          <Skeleton className="mt-8 h-12 w-full rounded-qp-control" />
        </div>
        <div className="flex justify-between">
          <Skeleton className="h-10 w-20 rounded-qp-control" />
          <Skeleton className="h-11 w-32 rounded-qp-control" />
        </div>
      </div>
      {aside && (
        <div className="hidden lg:block">
          <Skeleton className="h-2.5 w-32" />
          <Skeleton className="mt-3 h-64 w-full rounded-qp-panel" />
        </div>
      )}
    </div>
  );
}
