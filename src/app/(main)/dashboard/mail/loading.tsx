import { Skeleton } from "@/components/ui/skeleton";

export default function MailLoading() {
  return (
    <div className="flex h-full flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <Skeleton className="h-6 w-32 max-w-full" />
          <Skeleton className="h-4 w-64 max-w-full" />
        </div>
        <Skeleton className="size-8 shrink-0 rounded-md" />
      </div>
      <div className="flex flex-1 overflow-hidden rounded-xl bg-card shadow-xs">
        <div className="hidden w-64 space-y-3 border-r p-4 md:block">
          <Skeleton className="h-9 w-full rounded-md" />
          <div className="space-y-2 pt-2">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
          </div>
        </div>
        <div className="min-w-0 flex-1 space-y-4 p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-4">
            <Skeleton className="h-6 w-48 max-w-full" />
            <Skeleton className="h-8 w-24" />
          </div>
          <div className="space-y-3">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
            <Skeleton className="h-4 w-4/6" />
          </div>
        </div>
      </div>
    </div>
  );
}
