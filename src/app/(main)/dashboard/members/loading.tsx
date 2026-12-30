import { Card, CardAction, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

const MEMBER_ROW_KEYS = [
  "member-row-1",
  "member-row-2",
  "member-row-3",
  "member-row-4",
  "member-row-5",
  "member-row-6",
  "member-row-7",
  "member-row-8",
];

export default function DashboardMembersLoading() {
  return (
    <Card>
      <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <Skeleton className="h-6 w-32" />
            <Skeleton className="h-5 w-12 rounded-full" />
          </div>
          <Skeleton className="h-4 w-full max-w-60" />
        </div>
        <CardAction className="flex flex-wrap items-center gap-2">
          <Skeleton className="h-8 w-full max-w-56 sm:w-56" />
          <Skeleton className="h-8 w-24" />
          <Skeleton className="h-8 w-28" />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 px-0">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4">
          <div className="flex flex-wrap items-center gap-3">
            <Skeleton className="h-8 w-28" />
            <Skeleton className="h-8 w-28" />
          </div>
          <Skeleton className="h-8 w-20" />
        </div>

        {/* Table Skeleton */}
        <div className="overflow-hidden border-y">
          <div className="flex h-10 items-center border-b bg-muted/40 px-4">
            <Skeleton className="h-4 w-4 shrink-0" />
            <Skeleton className="ml-4 h-4 w-32 max-w-full" />
            <Skeleton className="ml-auto hidden h-4 w-28 sm:block" />
            <Skeleton className="ml-12 hidden h-4 w-20 md:block" />
            <Skeleton className="ml-auto h-4 w-12 shrink-0 sm:ml-12" />
          </div>
          <div className="divide-y">
            {MEMBER_ROW_KEYS.map((key) => (
              <div key={key} className="flex h-14 min-w-0 items-center px-4">
                <Skeleton className="h-4 w-4 shrink-0" />
                <Skeleton className="ml-4 h-9 w-9 shrink-0 rounded-full" />
                <div className="ml-3 min-w-0 flex-1 space-y-1">
                  <Skeleton className="h-4 w-40 max-w-full sm:w-52" />
                  <Skeleton className="h-3 w-28 max-w-full" />
                </div>
                <Skeleton className="ml-auto hidden h-6 w-16 rounded-full sm:block" />
                <Skeleton className="ml-12 hidden h-4 w-24 md:block" />
                <Skeleton className="ml-auto h-8 w-8 shrink-0 rounded-md sm:ml-12" />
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
