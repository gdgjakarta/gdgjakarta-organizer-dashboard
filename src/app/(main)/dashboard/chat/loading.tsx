import { Skeleton } from "@/components/ui/skeleton";

export default function ChatLoading() {
  return (
    <div className="flex h-full flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <Skeleton className="h-6 w-32 max-w-full" />
          <Skeleton className="h-4 w-64 max-w-full" />
        </div>
        <Skeleton className="size-8 shrink-0 rounded-md" />
      </div>
      <div className="flex-1 space-y-4 rounded-xl bg-card p-4 shadow-xs">
        <div className="flex items-center gap-3">
          <Skeleton className="size-10 shrink-0 rounded-full" />
          <Skeleton className="h-10 w-64 max-w-full rounded-xl" />
        </div>
        <div className="flex items-center justify-end gap-3">
          <Skeleton className="h-10 w-48 max-w-full rounded-xl" />
          <Skeleton className="size-10 shrink-0 rounded-full" />
        </div>
        <div className="flex items-center gap-3">
          <Skeleton className="size-10 shrink-0 rounded-full" />
          <Skeleton className="h-16 w-80 max-w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}
