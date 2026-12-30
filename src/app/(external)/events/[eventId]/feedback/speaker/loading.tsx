import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function SpeakerFeedbackLoading() {
  return (
    <div
      role="status"
      className="mx-auto max-w-2xl space-y-6 px-4 py-8"
      aria-busy="true"
      aria-label="Loading speaker feedback form"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Skeleton className="h-8 w-28 rounded-md" />
        <Skeleton className="h-5 w-32 rounded-full" />
      </div>

      {/* Header Card Skeleton */}
      <Card>
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap gap-3">
            <Skeleton className="h-4 w-40 max-w-full" />
            <Skeleton className="h-4 w-28 max-w-full" />
          </div>
          <Skeleton className="h-8 w-3/5" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-4/5" />
        </CardHeader>
      </Card>

      {/* Privacy Gate Card Skeleton */}
      <Card>
        <CardHeader className="space-y-2 pb-3">
          <Skeleton className="h-5 w-48 max-w-full" />
          <Skeleton className="h-4 w-3/4" />
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Skeleton className="h-20 w-full rounded-lg" />
            <Skeleton className="h-20 w-full rounded-lg" />
          </div>
          <Skeleton className="h-9 w-full rounded-md" />
        </CardContent>
      </Card>

      {/* Question Section Skeletons */}
      {[1, 2, 3].map((idx) => (
        <Card key={idx}>
          <CardHeader className="space-y-2 pb-4">
            <Skeleton className="h-6 w-44 max-w-full" />
            <Skeleton className="h-4 w-64 max-w-full" />
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2">
              <Skeleton className="h-4 w-3/4" />
              <div className="grid grid-cols-5 gap-2">
                <Skeleton className="h-11 w-full rounded-md" />
                <Skeleton className="h-11 w-full rounded-md" />
                <Skeleton className="h-11 w-full rounded-md" />
                <Skeleton className="h-11 w-full rounded-md" />
                <Skeleton className="h-11 w-full rounded-md" />
              </div>
            </div>
            <div className="space-y-2">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-24 w-full rounded-md" />
            </div>
          </CardContent>
        </Card>
      ))}

      <Skeleton className="h-11 w-full rounded-md" />
    </div>
  );
}
