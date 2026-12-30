import { Skeleton } from "@/components/ui/skeleton";

export default function PartnershipLoading() {
  return (
    <div aria-busy="true" className="flex flex-col pb-20">
      {/* 1. Centered Partnership Hero + 3-col Stats */}
      <section className="pt-12 pb-16 sm:pt-16 sm:pb-20 lg:pt-20 lg:pb-24">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-4xl flex-col items-center text-center">
            <Skeleton className="h-7 w-56 rounded-full" />
            <Skeleton className="mt-6 h-12 w-full max-w-2xl sm:h-16" />
            <Skeleton className="mt-3 h-12 w-3/4 max-w-xl sm:h-16" />
            <div className="mt-6 w-full max-w-3xl space-y-2">
              <Skeleton className="mx-auto h-4 w-full" />
              <Skeleton className="mx-auto h-4 w-4/5" />
            </div>
            <Skeleton className="mt-8 h-12 w-48 rounded-full" />

            <div className="mt-14 grid w-full gap-4 sm:grid-cols-3">
              {["p-stat-1", "p-stat-2", "p-stat-3"].map((id) => (
                <div key={id} className="rounded-2xl border bg-card p-6 text-center">
                  <Skeleton className="mx-auto h-9 w-24" />
                  <Skeleton className="mx-auto mt-2 h-4 w-36" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Featured Event Spotlight Card (12-col split: narrative + demographics) */}
      <section className="container mx-auto px-4 py-12 sm:px-6 lg:px-8">
        <div className="rounded-3xl border bg-muted/20 p-5 sm:rounded-[2.5rem] sm:p-12 lg:p-16">
          <div className="grid grid-cols-1 gap-10 sm:gap-12 lg:grid-cols-12 lg:items-center">
            <div className="min-w-0 space-y-6 lg:col-span-7">
              <Skeleton className="h-6 w-48 max-w-full rounded-full" />
              <Skeleton className="h-12 w-3/4" />
              <div className="space-y-2">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-5/6" />
              </div>
              <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
                {["hl-1", "hl-2", "hl-3", "hl-4"].map((id) => (
                  <div key={id} className="rounded-xl border bg-background/80 p-4">
                    <Skeleton className="h-4 w-32 max-w-full" />
                    <Skeleton className="mt-2 h-3 w-24 max-w-full" />
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-2 pt-2">
                {["tr-1", "tr-2", "tr-3", "tr-4", "tr-5"].map((id) => (
                  <Skeleton key={id} className="h-7 w-24 rounded-full" />
                ))}
              </div>
            </div>

            <div className="min-w-0 rounded-2xl border bg-card p-5 sm:p-6 lg:col-span-5">
              <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
                <Skeleton className="h-5 w-44 max-w-full" />
                <Skeleton className="h-4 w-24" />
              </div>
              <div className="space-y-5">
                {["demo-1", "demo-2", "demo-3"].map((id) => (
                  <div key={id} className="space-y-2">
                    <div className="flex justify-between">
                      <Skeleton className="h-4 w-36" />
                      <Skeleton className="h-4 w-12" />
                    </div>
                    <Skeleton className="h-2.5 w-full rounded-full" />
                    <Skeleton className="h-3 w-5/6" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
