import { Skeleton } from "@/components/ui/skeleton";

export default function VoucherReportLoading() {
  return (
    <div aria-busy="true" className="container mx-auto max-w-5xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
      <div className="space-y-3">
        <Skeleton className="h-6 w-44 rounded-full" />
        <Skeleton className="h-9 w-72 max-w-full" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {["vr-kpi-1", "vr-kpi-2", "vr-kpi-3"].map((id) => (
          <div key={id} className="rounded-xl border bg-card p-5 space-y-2">
            <Skeleton className="h-3.5 w-28" />
            <Skeleton className="h-8 w-20" />
          </div>
        ))}
      </div>

      <div className="rounded-2xl border bg-card p-6 space-y-4">
        <Skeleton className="h-5 w-48" />
        {["vr-row-1", "vr-row-2", "vr-row-3", "vr-row-4"].map((id) => (
          <Skeleton key={id} className="h-10 w-full rounded-lg" />
        ))}
      </div>
    </div>
  );
}
