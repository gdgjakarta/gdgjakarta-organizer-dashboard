import { Skeleton } from "@/components/ui/skeleton";

const SKELETON_KEYS = ["one", "two", "three"] as const;

export default function RateCardLoading() {
  return (
    <div aria-busy="true" aria-live="polite" className="bg-background">
      <section className="border-b border-border/60 bg-gradient-to-b from-muted/40 to-background">
        <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-10 sm:px-6 sm:py-14">
          <div className="flex flex-wrap gap-2">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-5 w-40" />
          </div>
          <div className="space-y-3">
            <Skeleton className="h-4 w-56" />
            <Skeleton className="h-10 w-full max-w-2xl" />
            <Skeleton className="h-4 w-full max-w-xl" />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {SKELETON_KEYS.map((key) => (
              <Skeleton key={key} className="h-28 w-full rounded-xl" />
            ))}
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-9 w-40" />
            <Skeleton className="h-9 w-36" />
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-6xl space-y-6 px-4 py-10 sm:px-6">
        <div className="space-y-2">
          <Skeleton className="h-6 w-64" />
          <Skeleton className="h-4 w-96" />
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {SKELETON_KEYS.map((key) => (
            <Skeleton key={key} className="h-72 w-full rounded-xl" />
          ))}
        </div>
      </section>

      <section className="border-y border-border/60 bg-muted/20">
        <div className="mx-auto w-full max-w-6xl space-y-3 px-4 py-10 sm:px-6">
          {SKELETON_KEYS.map((key) => (
            <Skeleton key={key} className="h-20 w-full rounded-xl" />
          ))}
        </div>
      </section>
    </div>
  );
}
