import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function EventsDirectoryLoading() {
  return (
    <div aria-busy="true" className="container mx-auto px-4 py-12 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-col items-center space-y-3 text-center">
        <Skeleton className="h-11 w-72 max-w-full sm:h-12" />
        <Skeleton className="h-5 w-full max-w-xl" />
      </div>

      {/* Centered Search & Filter Bar matching EventsDirectory */}
      <div className="mx-auto mb-8 max-w-xl space-y-3">
        <Skeleton className="h-10 w-full rounded-full" />
        <div className="flex flex-wrap justify-center gap-2">
          <Skeleton className="h-8 w-20 rounded-full" />
          <Skeleton className="h-8 w-24 rounded-full" />
          <Skeleton className="h-8 w-20 rounded-full" />
        </div>
      </div>

      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 8 }).map((_, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: Static skeleton array
          <Card key={`event-skeleton-${index}`} className="flex flex-col overflow-hidden">
            <Skeleton className="aspect-video w-full rounded-none" />
            <CardHeader className="space-y-2">
              <Skeleton className="h-6 w-4/5" />
              <Skeleton className="h-4 w-1/3" />
            </CardHeader>
            <CardContent className="flex-1 space-y-2">
              <Skeleton className="h-3.5 w-full" />
              <Skeleton className="h-3.5 w-5/6" />
              <Skeleton className="h-3.5 w-2/3" />
            </CardContent>
            <CardFooter>
              <Skeleton className="h-9 w-full rounded-md" />
            </CardFooter>
          </Card>
        ))}
      </div>
    </div>
  );
}
