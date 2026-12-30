import { Skeleton } from "@/components/ui/skeleton";

const SKELETON_KEYS = ["one", "two", "three"] as const;
const SERVICE_KEYS = ["one", "two", "three", "four"] as const;

export default function RateCardLoading() {
  return (
    <div aria-busy="true" aria-live="polite" className="bg-background">
      <section className="border-b border-border/60 bg-gradient-to-b from-muted/50 via-background to-background">
        <div className="mx-auto w-full max-w-6xl space-y-8 px-4 py-12 sm:px-6 sm:py-16">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              <Skeleton className="h-6 w-36 rounded-full" />
              <Skeleton className="h-6 w-40 rounded-full" />
            </div>
            <Skeleton className="h-6 w-32 rounded-full" />
          </div>
          <div className="space-y-4">
            <Skeleton className="h-4 w-56 max-w-full" />
            <Skeleton className="h-12 w-full max-w-2xl" />
            <Skeleton className="h-5 w-full max-w-xl" />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {SKELETON_KEYS.map((key) => (
              <Skeleton key={key} className="h-32 w-full rounded-2xl" />
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Skeleton className="h-10 w-48 max-w-full rounded-full" />
            <Skeleton className="h-10 w-44 max-w-full rounded-full" />
            <Skeleton className="h-8 w-32 rounded-full" />
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-6xl space-y-8 px-4 py-12 sm:px-6 sm:py-16">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-8 w-72 max-w-full" />
            <Skeleton className="h-4 w-96 max-w-full" />
          </div>
          <Skeleton className="h-16 w-full max-w-md rounded-2xl" />
        </div>
        <div className="grid gap-5 md:grid-cols-3">
          {SKELETON_KEYS.map((key) => (
            <Skeleton key={key} className="h-80 w-full rounded-2xl" />
          ))}
        </div>
      </section>

      <section className="border-y border-border/60 bg-muted/25">
        <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-12 sm:px-6 sm:py-16">
          <div className="space-y-2">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-8 w-56" />
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {SERVICE_KEYS.map((key) => (
              <Skeleton key={key} className="h-28 w-full rounded-2xl" />
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
