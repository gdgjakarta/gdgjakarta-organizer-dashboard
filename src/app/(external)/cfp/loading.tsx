import { Skeleton } from "@/components/ui/skeleton";

export default function PublicCfpDirectoryLoading() {
  return (
    <div className="container mx-auto space-y-10 px-4 py-12 sm:px-6 lg:px-8" role="status" aria-busy="true">
      <div className="mx-auto max-w-2xl space-y-3 text-center">
        <Skeleton className="mx-auto h-6 w-40 rounded-full" />
        <Skeleton className="mx-auto h-10 w-72 max-w-full" />
        <Skeleton className="mx-auto h-5 w-full max-w-lg" />
      </div>

      <div className="space-y-4">
        <Skeleton className="h-7 w-56 max-w-full" />
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((idx) => (
            <div key={idx} className="overflow-hidden rounded-2xl border bg-card">
              <Skeleton className="aspect-[2560/650] w-full rounded-none" />
              <div className="space-y-3 p-5">
                <Skeleton className="h-5 w-28 rounded-full" />
                <Skeleton className="h-6 w-4/5" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-2/3" />
                <div className="flex gap-2 pt-2">
                  <Skeleton className="h-5 w-16 rounded-full" />
                  <Skeleton className="h-5 w-20 rounded-full" />
                </div>
                <Skeleton className="mt-2 h-9 w-full rounded-lg" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
