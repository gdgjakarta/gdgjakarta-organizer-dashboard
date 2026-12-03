import { Shimmer } from "@/components/shimmer";

export default function RootLoading() {
  return (
    <div
      className="mx-auto w-full max-w-7xl space-y-6 p-6 md:p-8"
      role="status"
      aria-busy="true"
      aria-label="Loading page"
    >
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2">
          <Shimmer className="h-7 w-48" />
          <Shimmer className="h-4 w-72 max-w-full" />
        </div>
        <Shimmer className="h-9 w-28" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Shimmer className="h-24 rounded-xl" />
        <Shimmer className="h-24 rounded-xl" />
        <Shimmer className="h-24 rounded-xl" />
        <Shimmer className="h-24 rounded-xl" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Shimmer className="h-64 rounded-xl lg:col-span-2" />
        <Shimmer className="h-64 rounded-xl" />
      </div>
    </div>
  );
}
