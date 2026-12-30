import { Skeleton } from "@/components/ui/skeleton";

export default function EventDetailLoading() {
  return (
    <div className="flex min-w-0 flex-col gap-6" aria-busy="true">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b pb-5">
        {/* Row 1: Breadcrumb, Event Switcher & 5 Actions */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Skeleton className="h-8 w-20 shrink-0" />
            <span className="select-none text-muted-foreground/40 text-sm">/</span>
            <Skeleton className="h-8 w-44 min-w-0 flex-1 sm:w-64 sm:flex-none" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Skeleton className="h-8 w-16" />
            <Skeleton className="h-8 w-16" />
            <Skeleton className="h-8 w-28" />
            <Skeleton className="h-8 w-28" />
            <Skeleton className="h-8 w-32" />
          </div>
        </div>

        {/* Row 2: Event Hero Card */}
        <div className="flex flex-col gap-4 rounded-xl border bg-muted/30 p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 flex-1 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <Skeleton className="h-5 w-20 rounded-full" />
              <Skeleton className="h-5 w-20 rounded-full" />
              <Skeleton className="h-5 w-24 rounded-full" />
            </div>
            <Skeleton className="h-7 w-3/4 max-w-xl sm:h-8" />
            <div className="flex flex-wrap items-center gap-3">
              <Skeleton className="h-4 w-full max-w-56" />
              <Skeleton className="h-4 w-full max-w-44" />
            </div>
          </div>

          <div className="w-full min-w-0 shrink-0 space-y-2 rounded-lg border bg-card px-4 py-3 lg:w-60">
            <div className="flex items-center justify-between">
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-4 w-10" />
            </div>
            <Skeleton className="h-2 w-full rounded-full" />
            <Skeleton className="h-3 w-full max-w-40" />
          </div>
        </div>

        {/* Row 3: 4-Column KPI Summary Strip */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {["registrants", "checked-in", "delivery", "refunds"].map((cardKey) => (
            <div key={cardKey} className="space-y-2.5 rounded-xl border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-5 w-16 rounded-full" />
              </div>
              <Skeleton className="h-7 w-16" />
              <Skeleton className="h-3 w-full max-w-40" />
            </div>
          ))}
        </div>
      </div>

      {/* Full-Width Content Table Card */}
      <div className="min-w-0 rounded-xl border bg-card p-4 shadow-xs sm:p-6">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Skeleton className="h-6 w-full max-w-48" />
          <div className="flex flex-wrap items-center gap-2">
            <Skeleton className="h-9 w-full flex-1 sm:w-56 sm:flex-none" />
            <Skeleton className="h-9 w-24 shrink-0" />
          </div>
        </div>
        <div className="space-y-3">
          <Skeleton className="h-10 w-full rounded-lg" />
          <Skeleton className="h-12 w-full rounded-lg" />
          <Skeleton className="h-12 w-full rounded-lg" />
          <Skeleton className="h-12 w-full rounded-lg" />
          <Skeleton className="h-12 w-full rounded-lg" />
          <Skeleton className="h-12 w-full rounded-lg" />
        </div>
      </div>
    </div>
  );
}
