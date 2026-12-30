import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div aria-busy="true" className="container mx-auto max-w-5xl space-y-10 px-4 py-10 sm:px-6 lg:px-8">
      {/* Top utility row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-8 w-36" />
      </div>

      {/* Hero skeleton */}
      <div className="space-y-4">
        <Skeleton className="h-6 w-52 max-w-full rounded-full" />
        <Skeleton className="h-11 w-80 max-w-full" />
        <Skeleton className="h-5 w-full max-w-2xl" />
        <div className="flex flex-wrap gap-2 pt-2">
          <Skeleton className="h-8 w-24 rounded-full" />
          <Skeleton className="h-8 w-28 rounded-full" />
          <Skeleton className="h-8 w-32 rounded-full" />
          <Skeleton className="h-8 w-24 rounded-full" />
          <Skeleton className="h-8 w-28 rounded-full" />
          <Skeleton className="h-8 w-24 rounded-full" />
        </div>
      </div>

      {/* Two banner cards */}
      <div className="space-y-6">
        <Skeleton className="h-44 w-full rounded-xl" />
        <Skeleton className="h-36 w-full rounded-xl" />
      </div>

      {/* 4-card criteria grid */}
      <div className="grid gap-4 sm:grid-cols-2">
        <Skeleton className="h-44 w-full rounded-xl" />
        <Skeleton className="h-44 w-full rounded-xl" />
        <Skeleton className="h-44 w-full rounded-xl" />
        <Skeleton className="h-44 w-full rounded-xl" />
      </div>

      {/* 6-card gallery skeleton */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        {Array.from({ length: 6 }).map((_, idx) => (
          <Skeleton key={`gallery-skel-${idx}`} className="aspect-[4/3] w-full rounded-xl" />
        ))}
      </div>

      {/* Folder tree skeleton */}
      <Skeleton className="h-64 w-full rounded-xl" />
    </div>
  );
}
