import { Skeleton } from "@/components/ui/skeleton";

export default function BrandGuidelinesLoading() {
  return (
    <div className="min-h-screen bg-background" aria-busy="true">
      <section className="border-b bg-muted/20 py-14 sm:py-20">
        <div className="container mx-auto max-w-6xl space-y-6 px-4 text-center sm:px-6 lg:px-8">
          <div className="flex justify-center">
            <Skeleton className="h-6 w-48 rounded-full" />
          </div>
          <div className="flex justify-center">
            <Skeleton className="h-16 w-80 max-w-full sm:h-20 sm:w-[460px]" />
          </div>
          <Skeleton className="mx-auto h-10 w-72 max-w-full" />
          <Skeleton className="mx-auto h-5 w-2xl max-w-full" />
          <div className="flex justify-center gap-3 pt-2">
            <Skeleton className="h-9 w-36 rounded-md" />
            <Skeleton className="h-9 w-32 rounded-md" />
          </div>
        </div>
      </section>

      <div className="border-b py-3">
        <div className="container mx-auto flex max-w-6xl gap-2 overflow-hidden px-4 sm:px-6 lg:px-8">
          {Array.from({ length: 8 }).map((_, idx) => (
            <Skeleton key={`jump-${idx}`} className="h-7 w-24 shrink-0 rounded-full" />
          ))}
        </div>
      </div>

      <div className="container mx-auto max-w-6xl space-y-16 px-4 py-12 sm:px-6 lg:px-8">
        <div className="space-y-4">
          <Skeleton className="h-9 w-64" />
          <Skeleton className="h-36 w-full rounded-2xl" />
        </div>
        <div className="space-y-4">
          <Skeleton className="h-9 w-56" />
          <Skeleton className="h-56 w-full rounded-2xl" />
        </div>
        <div className="grid gap-6 md:grid-cols-2">
          <Skeleton className="h-64 w-full rounded-2xl" />
          <Skeleton className="h-64 w-full rounded-2xl" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <Skeleton key={`swatch-${idx}`} className="h-44 w-full rounded-xl" />
          ))}
        </div>
      </div>
    </div>
  );
}
