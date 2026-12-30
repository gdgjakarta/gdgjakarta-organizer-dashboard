import { Card, CardAction, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

const TABLE_ROW_KEYS = ["event-row-1", "event-row-2", "event-row-3", "event-row-4", "event-row-5", "event-row-6"];

export default function DashboardEventsLoading() {
  return (
    <Card>
      <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-1.5">
          <Skeleton className="h-6 w-36" />
          <Skeleton className="h-4 w-full max-w-64" />
        </div>
        <CardAction className="col-start-1 row-start-auto flex w-full flex-wrap items-center gap-2 justify-self-stretch sm:col-start-auto sm:w-auto sm:justify-self-end">
          <Skeleton className="h-8 w-full sm:w-60" />
          <Skeleton className="h-8 w-24" />
          <Skeleton className="h-8 w-28" />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 px-0">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4">
          <div className="flex flex-wrap items-center gap-3">
            <Skeleton className="h-8 w-28" />
            <Skeleton className="h-8 w-28" />
            <Skeleton className="h-8 w-28" />
          </div>
          <Skeleton className="h-8 w-20" />
        </div>

        {/* Table Skeleton */}
        <div className="overflow-hidden border-y">
          <div className="flex h-10 items-center border-b bg-muted/40 px-4">
            <Skeleton className="h-4 w-8 shrink-0" />
            <Skeleton className="ml-4 h-4 w-28 sm:w-40" />
            <Skeleton className="ml-auto hidden h-4 w-28 sm:block" />
            <Skeleton className="ml-12 hidden h-4 w-20 md:block" />
            <Skeleton className="ml-auto h-4 w-12 shrink-0 md:ml-12" />
          </div>
          <div className="divide-y">
            {TABLE_ROW_KEYS.map((key) => (
              <div key={key} className="flex h-16 items-center px-4">
                <Skeleton className="h-4 w-4 shrink-0" />
                <Skeleton className="ml-4 h-11 w-16 shrink-0 rounded-md" />
                <div className="ml-3 min-w-0 flex-1 space-y-1">
                  <Skeleton className="h-4 w-full max-w-48 sm:max-w-64" />
                  <Skeleton className="h-3 w-full max-w-32" />
                </div>
                <Skeleton className="ml-auto hidden h-6 w-20 shrink-0 rounded-full sm:block" />
                <Skeleton className="ml-12 hidden h-4 w-28 shrink-0 md:block" />
                <Skeleton className="ml-3 h-8 w-8 shrink-0 rounded-md md:ml-12" />
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-2">
          <Skeleton className="h-4 w-32" />
          <div className="flex items-center gap-2">
            <Skeleton className="h-8 w-20" />
            <Skeleton className="h-8 w-20" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
