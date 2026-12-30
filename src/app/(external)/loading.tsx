import { Skeleton } from "@/components/ui/skeleton";

export default function ExternalHomeLoading() {
  return (
    <div aria-busy="true" className="flex flex-col pb-16">
      {/* 1. Hero Section Skeleton (Left-aligned 12-col editorial hero + right featured card) */}
      <section className="border-b bg-muted/20 py-20 lg:py-28">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-16">
            {/* Left Column: Headline, CTAs, Stats */}
            <div className="flex flex-col items-start lg:col-span-7">
              <Skeleton className="h-7 w-44 rounded-full" />
              <div className="mt-6 w-full space-y-3">
                <Skeleton className="h-12 w-4/5 sm:h-16 lg:h-20" />
                <Skeleton className="h-12 w-3/4 sm:h-16 lg:h-20" />
              </div>
              <div className="mt-6 w-full max-w-xl space-y-2">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-5/6" />
              </div>
              <div className="mt-8 flex flex-wrap items-center gap-4">
                <Skeleton className="h-12 w-44 rounded-full" />
                <Skeleton className="h-12 w-44 rounded-full" />
              </div>
              <div className="mt-10 flex flex-wrap items-center gap-6">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-4 w-40" />
              </div>
            </div>

            {/* Right Column: Featured Event Showcase Card Skeleton */}
            <div className="min-w-0 lg:col-span-5">
              <div className="rounded-3xl border bg-card p-5 shadow-sm sm:rounded-[2.5rem] sm:p-8">
                <div className="flex items-center gap-2.5">
                  <Skeleton className="size-9 shrink-0 rounded-2xl" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <Skeleton className="h-3.5 w-36 max-w-full" />
                    <Skeleton className="h-3 w-44 max-w-full" />
                  </div>
                </div>
                <Skeleton className="mt-6 min-h-[220px] w-full rounded-2xl sm:min-h-[240px]" />
                <div className="mt-6 space-y-2.5">
                  <Skeleton className="h-3 w-32" />
                  <div className="flex flex-wrap gap-2">
                    <Skeleton className="h-6 w-20 rounded-full" />
                    <Skeleton className="h-6 w-24 rounded-full" />
                    <Skeleton className="h-6 w-28 rounded-full" />
                    <Skeleton className="h-6 w-24 rounded-full" />
                    <Skeleton className="h-6 w-16 rounded-full" />
                    <Skeleton className="h-6 w-20 rounded-full" />
                  </div>
                </div>
                <div className="mt-6 flex items-center justify-between gap-2 border-t pt-4">
                  <Skeleton className="h-4 w-48 max-w-full" />
                  <Skeleton className="size-4 shrink-0 rounded-full" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Featured Events Section Skeleton (Category pills + 3-col cards) */}
      <section className="container mx-auto px-4 py-16 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-wrap items-center gap-2">
          <Skeleton className="h-9 w-24 rounded-full" />
          <Skeleton className="h-9 w-28 rounded-full" />
          <Skeleton className="h-9 w-32 rounded-full" />
          <Skeleton className="h-9 w-28 rounded-full" />
          <Skeleton className="h-9 w-36 rounded-full" />
        </div>

        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 space-y-2">
            <Skeleton className="h-8 w-52 max-w-full" />
            <Skeleton className="h-4 w-72 max-w-full" />
          </div>
          <Skeleton className="h-9 w-28 shrink-0 rounded-full" />
        </div>

        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {["event-sk-1", "event-sk-2", "event-sk-3"].map((skeletonId) => (
            <div key={skeletonId} className="flex flex-col overflow-hidden rounded-2xl border bg-card">
              <Skeleton className="aspect-video w-full rounded-none" />
              <div className="flex flex-1 flex-col p-5">
                <Skeleton className="h-5 w-3/4" />
                <Skeleton className="mt-2 h-3.5 w-1/3" />
                <div className="mt-4 space-y-1.5">
                  <Skeleton className="h-3 w-full" />
                  <Skeleton className="h-3 w-4/5" />
                </div>
                <div className="mt-6 border-t pt-4">
                  <Skeleton className="h-9 w-full rounded-full" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Captured Moments Strip Skeleton */}
      <section className="border-t py-16">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mb-8 space-y-3">
            <Skeleton className="h-6 w-36 rounded-full" />
            <Skeleton className="h-10 w-64" />
            <Skeleton className="h-4 w-full max-w-xl" />
          </div>
          <div className="flex gap-5 overflow-hidden">
            {["moment-sk-1", "moment-sk-2", "moment-sk-3"].map((id) => (
              <Skeleton key={id} className="aspect-[4/3] w-[82vw] shrink-0 rounded-2xl sm:w-[360px] lg:w-[400px]" />
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
