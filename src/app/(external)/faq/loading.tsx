import { Skeleton } from "@/components/ui/skeleton";

export default function FaqLoading() {
  return (
    <div aria-busy="true" className="container mx-auto max-w-4xl space-y-8 px-4 py-12 sm:px-6 lg:px-8">
      {/* Back link + Header */}
      <div className="space-y-4">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-6 w-48 rounded-full" />
        <Skeleton className="h-10 w-80 max-w-full" />
        <Skeleton className="h-4 w-full max-w-2xl" />
      </div>

      {/* Verification Notice Banner */}
      <div className="rounded-xl border bg-card p-5 space-y-2">
        <Skeleton className="h-5 w-56 max-w-full" />
        <Skeleton className="h-3.5 w-full" />
        <Skeleton className="h-3.5 w-4/5" />
      </div>

      {/* Centered Search + Category Pills */}
      <div className="space-y-4">
        <Skeleton className="mx-auto h-10 w-full max-w-xl rounded-full" />
        <div className="flex flex-wrap justify-center gap-2">
          <Skeleton className="h-8 w-20 rounded-full" />
          <Skeleton className="h-8 w-28 rounded-full" />
          <Skeleton className="h-8 w-32 rounded-full" />
          <Skeleton className="h-8 w-24 rounded-full" />
        </div>
      </div>

      {/* FAQ Accordion List */}
      <div className="divide-y rounded-2xl border bg-card px-5">
        {["faq-sk-1", "faq-sk-2", "faq-sk-3", "faq-sk-4", "faq-sk-5"].map((id) => (
          <div key={id} className="flex items-center justify-between py-4">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="size-4 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}
