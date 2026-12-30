import { Skeleton } from "@/components/ui/skeleton";

export default function PaymentPolicyLoading() {
  return (
    <div aria-busy="true" className="container mx-auto max-w-4xl space-y-8 px-4 py-12 sm:px-6 lg:px-8">
      <div className="space-y-4">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-6 w-52 max-w-full rounded-full" />
        <Skeleton className="h-10 w-64 max-w-full" />
        <Skeleton className="h-4 w-full max-w-2xl" />
      </div>

      <div className="rounded-xl border bg-card p-5 space-y-2">
        <Skeleton className="h-5 w-60 max-w-full" />
        <Skeleton className="h-3.5 w-full" />
        <Skeleton className="h-3.5 w-5/6" />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {["pp-ch-1", "pp-ch-2", "pp-ch-3"].map((id) => (
          <div key={id} className="rounded-xl border bg-card p-5 space-y-2">
            <Skeleton className="size-8 rounded-lg" />
            <Skeleton className="h-4 w-32 max-w-full" />
            <Skeleton className="h-3.5 w-full" />
          </div>
        ))}
      </div>

      <div className="space-y-4">
        {["pp-sec-1", "pp-sec-2", "pp-sec-3"].map((id) => (
          <div key={id} className="rounded-2xl border bg-card p-5 space-y-3 sm:p-6">
            <Skeleton className="h-5 w-48 max-w-full" />
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-3/4" />
          </div>
        ))}
      </div>
    </div>
  );
}
