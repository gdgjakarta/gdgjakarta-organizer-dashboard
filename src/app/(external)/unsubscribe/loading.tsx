import { Shimmer } from "@/components/shimmer";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";

export default function UnsubscribeLoading() {
  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-6 px-4 py-10 sm:py-16">
      <Card aria-busy="true">
        <CardHeader className="space-y-3">
          <Shimmer className="h-5 w-32 rounded-full" />
          <Shimmer className="h-7 w-64" />
          <Shimmer className="h-4 w-52" />
        </CardHeader>
        <CardContent className="space-y-5">
          <Shimmer className="h-28 w-full rounded-lg" />
          <div className="space-y-2.5">
            <Shimmer className="h-4 w-48" />
            <Shimmer className="h-11 w-full rounded-lg" />
            <Shimmer className="h-11 w-full rounded-lg" />
            <Shimmer className="h-11 w-full rounded-lg" />
            <Shimmer className="h-11 w-full rounded-lg" />
            <Shimmer className="h-11 w-full rounded-lg" />
          </div>
          <Shimmer className="h-px w-full" />
          <Shimmer className="h-10 w-full rounded-md" />
        </CardContent>
        <CardFooter className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <Shimmer className="h-9 w-full sm:w-40" />
          <Shimmer className="h-9 w-full sm:w-48" />
        </CardFooter>
      </Card>
    </div>
  );
}
