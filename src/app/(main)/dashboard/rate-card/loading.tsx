import { Shimmer } from "@/components/shimmer";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

const SKELETON_KEYS = ["one", "two", "three"] as const;

export default function RateCardDashboardLoading() {
  return (
    <div aria-busy="true" aria-live="polite" className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-2">
          <Shimmer className="h-6 w-40 max-w-full" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <div className="flex flex-wrap gap-2">
          <Shimmer className="h-9 w-32 rounded-md" />
          <Shimmer className="h-9 w-32 rounded-md" />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {SKELETON_KEYS.slice(0, 2).map((key) => (
          <Card key={key} className="border-border/70">
            <CardContent className="space-y-3 p-5">
              <div className="flex items-center justify-between">
                <Shimmer className="h-5 w-36" />
                <Shimmer className="h-5 w-20 rounded-full" />
              </div>
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-9 w-full" />
              <div className="grid grid-cols-2 gap-3">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Shimmer className="h-9 w-full max-w-md rounded-lg" />

      <div className="grid gap-4 lg:grid-cols-3">
        {SKELETON_KEYS.map((key) => (
          <Card key={key} className="border-border/70">
            <CardContent className="space-y-3 p-5">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-8 w-28" />
              <div className="space-y-2 pt-2">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-5/6" />
                <Skeleton className="h-4 w-4/6" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
