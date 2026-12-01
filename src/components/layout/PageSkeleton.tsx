interface PageSkeletonProps {
  label?: string;
}

export function PageSkeleton({
  label = "Memuat data toko...",
}: PageSkeletonProps) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-live="polite"
      className="min-h-screen bg-canvas px-3 py-5 sm:px-6 sm:py-8"
    >
      <div className="mx-auto max-w-7xl space-y-5">
        {/* Baris Header Skeleton */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2">
            <div className="skeleton-bar h-7 w-56 rounded-lg" />
            <div className="skeleton-bar h-4 w-72 max-w-full rounded-md" />
          </div>
          <div className="skeleton-bar h-11 w-40 rounded-xl" />
        </div>

        {/* Panel Fokus Gelap Nusantara Ledger */}
        <div className="rounded-2xl bg-pine p-5 text-white shadow-sm sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-2.5">
              <div className="h-3.5 w-32 rounded bg-white/15" />
              <div className="h-8 w-52 rounded-lg bg-white/20" />
              <div className="h-3.5 w-64 max-w-full rounded bg-white/15" />
            </div>
            <div className="h-11 w-36 rounded-xl bg-copper/60" />
          </div>
        </div>

        {/* Grid Kartu Skeleton */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="rounded-2xl border border-canvas-border bg-white p-4"
            >
              <div className="skeleton-bar h-4 w-28 rounded" />
              <div className="skeleton-bar mt-3 h-7 w-36 rounded-lg" />
              <div className="skeleton-bar mt-3 h-3.5 w-full rounded" />
            </div>
          ))}
        </div>

        <p className="text-center text-xs font-semibold text-ink-muted">
          {label}
        </p>
      </div>
    </div>
  );
}
