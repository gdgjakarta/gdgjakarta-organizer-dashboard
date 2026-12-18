import { Skeleton } from "@/components/ui/skeleton";

export default function LiveAgendaLoading() {
  return (
    <div aria-busy="true" className="container mx-auto max-w-5xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col items-center space-y-3 text-center">
        <Skeleton className="h-7 w-40 rounded-full" />
        <Skeleton className="h-10 w-80 max-w-full" />
        <Skeleton className="h-5 w-44 rounded-full" />
      </div>

      <div className="flex flex-wrap justify-center gap-2">
        <Skeleton className="h-9 w-32 rounded-full" />
        <Skeleton className="h-9 w-32 rounded-full" />
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        {["stage-1", "stage-2"].map((id) => (
          <div key={id} className="rounded-2xl border bg-card p-6 space-y-4">
            <div className="flex items-center justify-between">
              <Skeleton className="h-5 w-36" />
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>
            <Skeleton className="h-7 w-4/5" />
            <Skeleton className="h-4 w-1/2" />
            <div className="border-t pt-4 space-y-2">
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-5 w-3/4" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
