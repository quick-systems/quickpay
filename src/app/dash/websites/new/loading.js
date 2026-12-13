import { HeaderSkeleton, LoadingStatus, WizardSkeleton } from "@/components/Skeleton";

export default function Loading() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8">
      <LoadingStatus label="Loading website setup" />
      <HeaderSkeleton />
      <WizardSkeleton steps={4} />
    </div>
  );
}
