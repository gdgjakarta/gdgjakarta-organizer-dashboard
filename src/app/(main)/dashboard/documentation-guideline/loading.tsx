import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div aria-busy="true" className="space-y-6 pb-24">
      {/* Header skeleton */}
      <div className="flex flex-col gap-4 border-b pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Skeleton className="h-8 w-64 max-w-full" />
            <Skeleton className="h-5 w-20 rounded-full" />
          </div>
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <div className="flex flex-wrap gap-2">
          <Skeleton className="h-8 w-32" />
          <Skeleton className="h-8 w-32" />
          <Skeleton className="h-8 w-32" />
        </div>
      </div>

      {/* 5-tab bar skeleton */}
      <div className="flex max-w-full gap-2 overflow-x-auto scrollbar-none">
        <Skeleton className="h-9 w-36 shrink-0 rounded-md" />
        <Skeleton className="h-9 w-36 shrink-0 rounded-md" />
        <Skeleton className="h-9 w-32 shrink-0 rounded-md" />
        <Skeleton className="h-9 w-32 shrink-0 rounded-md" />
        <Skeleton className="h-9 w-24 shrink-0 rounded-md" />
      </div>

      {/* 2-column form cards skeleton */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="space-y-4 rounded-xl border bg-card p-6">
          <Skeleton className="h-5 w-44 max-w-full" />
          <Skeleton className="h-3.5 w-64 max-w-full" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
        <div className="space-y-4 rounded-xl border bg-card p-6">
          <Skeleton className="h-5 w-48 max-w-full" />
          <Skeleton className="h-3.5 w-72 max-w-full" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      </div>
    </div>
  );
}
