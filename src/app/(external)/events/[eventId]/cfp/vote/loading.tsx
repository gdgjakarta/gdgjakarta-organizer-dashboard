import { Skeleton } from "@/components/ui/skeleton";

const SKELETON_CARD_KEYS = ["card-1", "card-2", "card-3", "card-4"] as const;

export default function PublicCfpVoteLoading() {
  return (
    <div
      role="status"
      className="mx-auto max-w-7xl px-4 py-6 sm:px-6 md:py-8 lg:px-8"
      aria-busy="true"
      aria-label="Loading Community Proposal Voting"
    >
      {/* Back navigation */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <Skeleton className="h-8 w-40 rounded-lg" />
        <Skeleton className="h-8 w-36 rounded-lg" />
      </div>

      {/* Hero banner */}
      <div className="mb-6 space-y-4">
        <Skeleton className="aspect-[2560/650] min-h-40 w-full rounded-2xl sm:min-h-0" />
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Skeleton className="h-6 w-32 rounded-full" />
          <Skeleton className="h-6 w-40 rounded-full" />
          <Skeleton className="h-6 w-28 rounded-full" />
          <Skeleton className="h-6 w-44 rounded-full" />
        </div>
        <Skeleton className="h-9 w-2/3 rounded-lg" />
        <Skeleton className="h-5 w-1/2 rounded-lg" />
        <Skeleton className="h-12 w-full rounded-xl" />
      </div>

      {/* Auth / active vote banner */}
      <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-border/60 bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-5 w-56 max-w-full" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-11 w-48 max-w-full rounded-lg" />
      </div>

      {/* Filter toolbar */}
      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Skeleton className="h-9 w-full rounded-lg sm:col-span-2 lg:col-span-1" />
        <Skeleton className="h-9 w-full rounded-lg" />
        <Skeleton className="h-9 w-full rounded-lg" />
        <Skeleton className="h-9 w-full rounded-lg" />
      </div>

      {/* 2-column proposal cards */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {SKELETON_CARD_KEYS.map((key) => (
          <div key={key} className="flex min-w-0 flex-col gap-4 rounded-2xl border border-border/60 bg-card p-5">
            <div className="flex items-center gap-3">
              <Skeleton className="size-10 shrink-0 rounded-full" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className="h-4 w-40 max-w-full" />
                <Skeleton className="h-3.5 w-56 max-w-full" />
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Skeleton className="h-5 w-20 rounded-full" />
              <Skeleton className="h-5 w-28 rounded-full" />
              <Skeleton className="h-5 w-24 rounded-full" />
            </div>
            <div className="space-y-2">
              <Skeleton className="h-5 w-5/6" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-11/12" />
              <Skeleton className="h-4 w-3/4" />
            </div>
            <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-border/50 border-t pt-4">
              <Skeleton className="h-8 w-28 rounded-lg" />
              <div className="flex items-center gap-2">
                <Skeleton className="h-8 w-24 rounded-lg" />
                <Skeleton className="h-8 w-20 rounded-lg" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
