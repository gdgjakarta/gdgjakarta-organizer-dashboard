import { Skeleton } from "@/components/ui/skeleton";

export default function PurchasesLoading() {
  return (
    <div className="flex h-full flex-col gap-6 p-4 md:p-6 lg:p-8">
      <div className="space-y-1">
        <Skeleton className="h-8 w-44 max-w-full" />
        <Skeleton className="h-4 w-full max-w-72" />
      </div>

      <div className="space-y-4 rounded-xl bg-card p-4 shadow-xs sm:p-6">
        <Skeleton className="h-6 w-36 max-w-full" />
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: Static skeleton array
            <div key={`purchase-item-${i}`} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4">
              <div className="flex min-w-0 items-center gap-4">
                <Skeleton className="size-12 shrink-0 rounded-lg" />
                <div className="min-w-0 space-y-1">
                  <Skeleton className="h-4 w-40 max-w-full" />
                  <Skeleton className="h-3 w-24 max-w-full" />
                </div>
              </div>
              <Skeleton className="h-6 w-20 shrink-0 rounded-full" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
