export function SkeletonBlock({ className = "" }: { className?: string }) {
  return (
    <div
      className={`skeleton-shimmer rounded-xl ${className}`}
      aria-hidden="true"
    />
  );
}

export function KpiGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      aria-label="Loading metrics"
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="glass-panel rounded-2xl p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <SkeletonBlock className="h-3.5 w-28" />
            <SkeletonBlock className="h-9 w-9 rounded-xl" />
          </div>
          <SkeletonBlock className="h-7 w-36" />
          <SkeletonBlock className="h-3 w-44" />
        </div>
      ))}
    </div>
  );
}

export function TableSkeleton({
  rows = 6,
  cols = 5,
}: {
  rows?: number;
  cols?: number;
}) {
  return (
    <div className="glass-panel rounded-2xl overflow-hidden" aria-label="Loading records">
      <div className="border-b border-slate-900/10 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <SkeletonBlock className="h-9 w-64" />
        <div className="flex items-center gap-2">
          <SkeletonBlock className="h-9 w-24" />
          <SkeletonBlock className="h-9 w-24" />
        </div>
      </div>
      <div className="divide-y divide-slate-900/6 px-5">
        {Array.from({ length: rows }).map((_, rIdx) => (
          <div
            key={rIdx}
            className="grid gap-4 py-4"
            style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: cols }).map((__, cIdx) => (
              <SkeletonBlock
                key={cIdx}
                className={`h-4 ${cIdx === 0 ? "w-4/5" : "w-3/5"}`}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <KpiGridSkeleton count={4} />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="glass-panel rounded-2xl p-6 lg:col-span-2 space-y-4">
          <div className="flex justify-between items-center">
            <SkeletonBlock className="h-5 w-48" />
            <SkeletonBlock className="h-4 w-32" />
          </div>
          <SkeletonBlock className="h-64 w-full rounded-2xl" />
        </div>
        <div className="glass-panel rounded-2xl p-6 space-y-4">
          <SkeletonBlock className="h-5 w-40" />
          {Array.from({ length: 5 }).map((_, idx) => (
            <div key={idx} className="flex items-center justify-between py-2">
              <SkeletonBlock className="h-4 w-36" />
              <SkeletonBlock className="h-6 w-14 rounded-full" />
            </div>
          ))}
        </div>
      </div>
      <TableSkeleton rows={5} cols={5} />
    </div>
  );
}

export function DetailDrawerSkeleton() {
  return (
    <div className="space-y-5 p-1">
      <div className="flex items-center gap-4">
        <SkeletonBlock className="h-14 w-14 rounded-2xl" />
        <div className="space-y-2 flex-1">
          <SkeletonBlock className="h-5 w-48" />
          <SkeletonBlock className="h-3.5 w-60" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <SkeletonBlock className="h-20 rounded-xl" />
        <SkeletonBlock className="h-20 rounded-xl" />
      </div>
      <SkeletonBlock className="h-40 rounded-xl" />
      <SkeletonBlock className="h-36 rounded-xl" />
    </div>
  );
}
