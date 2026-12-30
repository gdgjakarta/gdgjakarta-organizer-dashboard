import { Skeleton } from "@/components/ui/skeleton";

export default function TasksLoading() {
  return (
    <div className="flex flex-col gap-4">
      <div className="space-y-1">
        <Skeleton className="h-8 w-48 max-w-full" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 py-2">
        <Skeleton className="h-9 w-full sm:w-64" />
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-24" />
          <Skeleton className="h-9 w-24" />
        </div>
      </div>

      <div className="overflow-hidden rounded-xl bg-card shadow-xs">
        <div className="flex h-11 items-center gap-4 border-b bg-muted/40 px-4">
          <Skeleton className="h-4 w-4 shrink-0" />
          <Skeleton className="h-4 w-20 shrink-0" />
          <Skeleton className="h-4 min-w-0 flex-1 max-w-48" />
          <Skeleton className="hidden h-4 w-20 shrink-0 sm:block" />
          <Skeleton className="hidden h-4 w-20 shrink-0 md:block" />
        </div>
        <div className="divide-y">
          {Array.from({ length: 8 }).map((_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: Static skeleton array
            <div key={`task-skeleton-${i}`} className="flex h-14 items-center gap-4 px-4">
              <Skeleton className="h-4 w-4 shrink-0" />
              <Skeleton className="h-4 w-16 shrink-0" />
              <Skeleton className="h-4 min-w-0 flex-1 max-w-60" />
              <Skeleton className="hidden h-6 w-20 shrink-0 rounded-full sm:block" />
              <Skeleton className="hidden h-6 w-16 shrink-0 rounded-full md:block" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
