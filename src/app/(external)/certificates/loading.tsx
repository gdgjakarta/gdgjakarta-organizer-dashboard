import { Skeleton } from "@/components/ui/skeleton";

export default function CertificatesLoading() {
  return (
    <div aria-busy="true" className="flex min-h-[70vh] items-center justify-center bg-muted/30 px-4 py-12">
      <div className="w-full max-w-lg rounded-2xl border bg-card p-8 space-y-5 shadow-xs">
        <div className="flex flex-col items-center space-y-3 text-center">
          <Skeleton className="size-12 rounded-full" />
          <Skeleton className="h-7 w-56" />
          <Skeleton className="h-4 w-full max-w-sm" />
        </div>
        <div className="space-y-3 pt-2">
          <Skeleton className="h-10 w-full rounded-lg" />
          <Skeleton className="h-10 w-full rounded-lg" />
        </div>
      </div>
    </div>
  );
}
