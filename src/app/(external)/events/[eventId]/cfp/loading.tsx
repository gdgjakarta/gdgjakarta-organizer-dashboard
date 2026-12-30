import { Skeleton } from "@/components/ui/skeleton";

export default function PublicCfpLoading() {
  return (
    <div
      role="status"
      className="mx-auto max-w-7xl px-4 py-6 sm:px-6 md:py-8 lg:px-8"
      aria-busy="true"
      aria-label="Loading Call for Speakers"
    >
      {/* Back link & header */}
      <div className="mb-6 space-y-4">
        <Skeleton className="h-8 w-40 rounded-lg" />
        <Skeleton className="aspect-[2560/650] min-h-40 w-full rounded-2xl sm:min-h-0" />
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Skeleton className="h-6 w-32 rounded-full" />
          <Skeleton className="h-6 w-44 rounded-full" />
          <Skeleton className="h-6 w-36 rounded-full" />
        </div>
        <Skeleton className="h-9 w-2/3 rounded-lg" />
        <Skeleton className="h-5 w-1/2 rounded-lg" />
      </div>

      {/* 2-Column Desktop Layout */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left Info Rail */}
        <div className="space-y-4 lg:col-span-4">
          <div className="space-y-3 rounded-2xl border border-border/60 bg-card p-5">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-14 w-full rounded-xl" />
            <Skeleton className="h-14 w-full rounded-xl" />
            <Skeleton className="h-14 w-full rounded-xl" />
          </div>
          <div className="space-y-3 rounded-2xl border border-border/60 bg-card p-5">
            <Skeleton className="h-5 w-36" />
            <div className="flex flex-wrap gap-2">
              <Skeleton className="h-6 w-20 rounded-full" />
              <Skeleton className="h-6 w-24 rounded-full" />
              <Skeleton className="h-6 w-16 rounded-full" />
              <Skeleton className="h-6 w-28 rounded-full" />
            </div>
          </div>
        </div>

        {/* Right Submission Card */}
        <div className="min-w-0 space-y-6 lg:col-span-8">
          <Skeleton className="h-16 w-full rounded-2xl" />
          <div className="space-y-5 rounded-2xl border border-border/60 bg-card p-6">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3">
              <Skeleton className="h-10 rounded-xl" />
              <Skeleton className="h-10 rounded-xl" />
              <Skeleton className="h-10 rounded-xl" />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Skeleton className="h-11 rounded-lg" />
              <Skeleton className="h-11 rounded-lg" />
            </div>
            <Skeleton className="h-28 w-full rounded-lg" />
            <Skeleton className="h-11 w-full rounded-lg" />
          </div>
        </div>
      </div>
    </div>
  );
}
