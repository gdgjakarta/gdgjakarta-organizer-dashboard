"use client";

import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function CfpKpiSkeleton() {
  return (
    <div
      role="status"
      className="grid grid-cols-2 gap-3 lg:grid-cols-4"
      aria-busy="true"
      aria-label="Loading CFP metrics"
    >
      {Array.from({ length: 4 }).map((_, i) => (
        <Card key={i} className="border-border/60">
          <CardContent className="space-y-2 p-4">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-7 w-14" />
            <Skeleton className="h-3 w-32" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export function CfpTableSkeleton() {
  return (
    <div role="status" className="space-y-3" aria-busy="true" aria-label="Loading CFP submissions">
      <div className="flex flex-wrap items-center gap-2">
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-9 w-36" />
        <Skeleton className="h-9 w-36" />
      </div>
      <div className="rounded-xl border border-border/60">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 border-b border-border/50 px-4 py-3.5 last:border-b-0">
            <Skeleton className="size-4 rounded" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <Skeleton className="h-4 w-64" />
              <Skeleton className="h-3 w-40" />
            </div>
            <Skeleton className="h-5 w-20 rounded-full" />
            <Skeleton className="h-5 w-16 rounded-full" />
            <Skeleton className="h-8 w-24 rounded-md" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function CfpReviewWorkspaceSkeleton() {
  return (
    <div role="status" className="grid gap-4 lg:grid-cols-12" aria-busy="true" aria-label="Loading review workspace">
      <Card className="border-border/60 lg:col-span-4">
        <CardHeader className="space-y-2 pb-3">
          <Skeleton className="h-9 w-full" />
          <div className="flex gap-2">
            <Skeleton className="h-7 w-20" />
            <Skeleton className="h-7 w-24" />
          </div>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="space-y-1.5 rounded-lg border border-border/50 p-3">
              <Skeleton className="h-4 w-4/5" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          ))}
        </CardContent>
      </Card>
      <Card className="border-border/60 lg:col-span-8">
        <CardHeader className="space-y-2">
          <Skeleton className="h-6 w-3/4" />
          <Skeleton className="h-4 w-1/3" />
        </CardHeader>
        <CardContent className="space-y-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-28 w-full" />
        </CardContent>
      </Card>
    </div>
  );
}

export function CfpVotingSubtabSkeleton() {
  return (
    <div role="status" className="space-y-5" aria-busy="true" aria-label="Loading community voting dashboard">
      {/* Header controls skeleton */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/60 bg-card p-4">
        <div className="space-y-1.5">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-3.5 w-72 max-w-full" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Skeleton className="h-8 w-32 rounded-md" />
          <Skeleton className="h-8 w-28 rounded-md" />
          <Skeleton className="h-8 w-36 rounded-md" />
        </div>
      </div>

      {/* 3-card KPI strip */}
      <div className="grid gap-3 sm:grid-cols-3">
        {["kpi-1", "kpi-2", "kpi-3"].map((id) => (
          <Card key={id} className="border-border/60">
            <CardContent className="space-y-2 p-4">
              <Skeleton className="h-3.5 w-28" />
              <Skeleton className="h-7 w-14" />
              <Skeleton className="h-3 w-36" />
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Leaderboard table card (5 rows) */}
      <Card className="border-border/60">
        <CardHeader className="space-y-1.5 pb-3">
          <Skeleton className="h-4 w-48" />
          <Skeleton className="h-3 w-64 max-w-full" />
        </CardHeader>
        <CardContent className="p-0">
          {["row-1", "row-2", "row-3", "row-4", "row-5"].map((id) => (
            <div key={id} className="flex items-center gap-4 border-border/50 border-t px-4 py-3.5">
              <Skeleton className="h-5 w-8 rounded" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className="h-4 w-56 max-w-full" />
                <Skeleton className="h-3 w-36" />
              </div>
              <Skeleton className="h-5 w-20 rounded-full" />
              <div className="space-y-1.5">
                <Skeleton className="h-3.5 w-16" />
                <Skeleton className="h-1.5 w-24 rounded-full" />
              </div>
              <Skeleton className="h-7 w-20 rounded-md" />
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Moderation comments card (3 items) */}
      <Card className="border-border/60">
        <CardHeader className="space-y-2 pb-3">
          <Skeleton className="h-4 w-52" />
          <Skeleton className="h-3 w-80 max-w-full" />
          <div className="flex flex-wrap gap-2 pt-1">
            <Skeleton className="h-9 w-48" />
            <Skeleton className="h-9 w-36" />
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {["cmt-1", "cmt-2", "cmt-3"].map((id) => (
            <div key={id} className="space-y-2 rounded-lg border border-border/50 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Skeleton className="h-5 w-32 rounded-full" />
                  <Skeleton className="h-3.5 w-28" />
                </div>
                <Skeleton className="h-5 w-16 rounded-full" />
              </div>
              <Skeleton className="h-12 w-full" />
              <div className="flex justify-end gap-2">
                <Skeleton className="h-7 w-16 rounded-md" />
                <Skeleton className="h-7 w-7 rounded-md" />
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
