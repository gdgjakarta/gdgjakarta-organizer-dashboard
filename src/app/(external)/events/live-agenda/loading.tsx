import { Skeleton } from "@/components/ui/skeleton";

export default function LiveAgendaLoading() {
  return (
    <div aria-busy="true" aria-label="Loading live agenda" className="container mx-auto flex flex-col px-4 py-6 sm:px-6 lg:px-8">
      <div className="min-h-[calc(100svh-12rem)] rounded-2xl border bg-card/60 p-4 sm:p-6 md:p-10">
        <div className="grid flex-1 grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Center column first in mobile DOM order */}
          <div className="flex min-w-0 flex-col items-center justify-center gap-8 lg:col-start-2 lg:row-start-1">
            <div className="flex max-w-full flex-col items-center gap-2">
              <Skeleton className="h-3.5 w-44 max-w-full rounded-full" />
              <Skeleton className="h-14 w-64 max-w-full rounded-xl sm:h-16" />
            </div>

            <div className="flex w-full flex-col items-center gap-2 rounded-2xl border bg-muted/40 p-4 sm:p-6">
              <Skeleton className="h-12 w-48 max-w-full rounded-lg sm:h-14" />
              <Skeleton className="h-4 w-36 max-w-full rounded-full" />
              <Skeleton className="h-3.5 w-44 max-w-full rounded-full" />
            </div>

            <div className="flex w-full flex-col gap-6">
              {["stage-1", "stage-2"].map((id) => (
                <div key={id} className="flex flex-col items-center gap-2.5">
                  <Skeleton className="h-4 w-36 max-w-full rounded-full" />
                  <Skeleton className="h-7 w-4/5 rounded-lg" />
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <Skeleton className="h-5 w-28 rounded-full" />
                    <Skeleton className="h-4 w-24 rounded-full" />
                  </div>
                </div>
              ))}
            </div>

            <div className="flex max-w-full flex-col items-center gap-1.5">
              <Skeleton className="h-4 w-32 rounded-full" />
              <Skeleton className="h-5 w-52 max-w-full rounded-md" />
            </div>
          </div>

          {/* Left column: Venue map 4:5 card */}
          <div className="flex min-w-0 flex-col items-center justify-center gap-6 lg:col-start-1 lg:row-start-1">
            <Skeleton className="h-7 w-32 rounded-lg" />
            <Skeleton className="aspect-[4/5] w-64 max-w-full rounded-2xl sm:w-72" />
            <div className="flex w-64 max-w-full flex-col items-center gap-2 sm:w-72">
              <Skeleton className="h-4 w-full rounded-full" />
              <Skeleton className="h-4 w-3/4 rounded-full" />
            </div>
          </div>

          {/* Right column: Feedback QR card */}
          <div className="flex min-w-0 flex-col items-center justify-center gap-6 lg:col-start-3 lg:row-start-1">
            <Skeleton className="h-7 w-64 max-w-full rounded-lg" />
            <div className="flex max-w-full flex-col items-center gap-3 rounded-2xl border bg-muted/40 p-4">
              <Skeleton className="size-48 max-w-full rounded-xl sm:size-64" />
              <Skeleton className="h-4 w-40 max-w-full rounded-full" />
            </div>
            <div className="flex w-64 max-w-full flex-col items-center gap-2">
              <Skeleton className="h-4 w-full rounded-full" />
              <Skeleton className="h-4 w-2/3 rounded-full" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
