import { Shimmer } from "@/components/shimmer";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";

export default function UnsubscribeLoading() {
  return (
    <div className="min-h-[calc(100vh-4rem)] bg-muted/30 px-4 py-8 sm:px-6 sm:py-12 lg:py-16">
      <div className="mx-auto w-full max-w-4xl space-y-6" aria-busy="true">
        {/* Page header shimmer */}
        <div className="space-y-3">
          <Shimmer className="h-5 w-36 max-w-full rounded-full" />
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Shimmer className="h-8 w-full max-w-72 sm:max-w-80" />
            <Shimmer className="h-8 w-52 max-w-full rounded-full" />
          </div>
        </div>

        {/* Two-column layout shimmer */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          <Card className="pt-0 lg:col-span-5">
            <Shimmer className="h-1 w-full rounded-none" />
            <CardHeader className="space-y-2 border-b pt-1">
              <Shimmer className="h-5 w-32 max-w-full rounded-full" />
              <Shimmer className="h-5 w-44 max-w-full" />
              <Shimmer className="h-4 w-56 max-w-full" />
            </CardHeader>
            <CardContent className="space-y-4">
              <Shimmer className="h-14 w-full rounded-lg" />
              <Shimmer className="h-14 w-full rounded-lg" />
              <Shimmer className="h-14 w-full rounded-lg" />
              <Shimmer className="h-16 w-full rounded-lg" />
            </CardContent>
          </Card>

          <Card className="lg:col-span-7">
            <CardHeader className="space-y-2">
              <Shimmer className="h-5 w-52 max-w-full" />
              <Shimmer className="h-4 w-full max-w-72" />
            </CardHeader>
            <CardContent className="space-y-3">
              <Shimmer className="h-12 w-full rounded-xl" />
              <Shimmer className="h-12 w-full rounded-xl" />
              <Shimmer className="h-12 w-full rounded-xl" />
              <Shimmer className="h-12 w-full rounded-xl" />
              <Shimmer className="h-12 w-full rounded-xl" />
              <Shimmer className="h-12 w-full rounded-xl" />
              <Shimmer className="mt-2 h-16 w-full rounded-xl" />
            </CardContent>
            <CardFooter className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-between">
              <Shimmer className="h-10 w-full sm:w-44" />
              <Shimmer className="h-10 w-full sm:w-52" />
            </CardFooter>
          </Card>
        </div>
      </div>
    </div>
  );
}
