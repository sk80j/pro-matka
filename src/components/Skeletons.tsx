export function MarketCardSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="pm-market-grid" aria-busy="true" aria-label="Loading markets">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="pm-market-card flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex-1 space-y-2.5">
              <div className="h-4 w-36 rounded-md pm-skeleton" />
              <div className="h-6 w-44 rounded-md pm-skeleton" />
              <div className="h-3.5 w-24 rounded-md pm-skeleton" />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <div className="w-11 h-11 rounded-xl pm-skeleton" />
              <div className="w-11 h-11 rounded-full pm-skeleton" />
            </div>
          </div>
          <div className="pt-3 border-t border-[var(--pm-border)] flex items-center justify-between gap-4">
            <div className="h-3.5 w-24 rounded pm-skeleton" />
            <div className="h-3.5 w-24 rounded pm-skeleton" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function PassbookSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="luxury-card rounded-2xl overflow-hidden" aria-busy="true" aria-label="Loading passbook entries">
      <div className="divide-y divide-[var(--pm-border)]">
        {Array.from({ length: rows }).map((_, idx) => (
          <div key={idx} className="p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="w-11 h-11 rounded-xl pm-skeleton shrink-0" />
              <div className="space-y-2 flex-1 max-w-xs">
                <div className="h-4 w-44 rounded pm-skeleton" />
                <div className="h-3 w-56 rounded pm-skeleton" />
              </div>
            </div>
            <div className="space-y-2 shrink-0 flex flex-col items-end">
              <div className="h-4 w-24 rounded pm-skeleton" />
              <div className="h-3 w-28 rounded pm-skeleton" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function BidsSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading bids">
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="luxury-card rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-2.5 flex-1">
            <div className="h-4 w-56 rounded pm-skeleton" />
            <div className="h-3.5 w-64 rounded pm-skeleton" />
          </div>
          <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
            <div className="h-4 w-24 rounded pm-skeleton" />
            <div className="h-3.5 w-16 rounded pm-skeleton" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function AppShellSkeleton() {
  return (
    <div className="min-h-screen pm-canvas-bg flex flex-col" aria-busy="true" aria-label="Loading PRO MATKA">
      <div className="h-16 border-b border-[var(--pm-border)] bg-[var(--pm-header)] px-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl pm-skeleton" />
          <div className="h-5 w-28 rounded pm-skeleton" />
        </div>
        <div className="flex items-center gap-2">
          <div className="w-11 h-11 rounded-xl pm-skeleton" />
          <div className="h-11 w-28 rounded-xl pm-skeleton" />
        </div>
      </div>
      <div className="max-w-5xl w-full mx-auto px-4 py-5 space-y-5">
        <div className="pm-quick-card p-4 grid grid-cols-2 gap-3">
          <div className="h-12 rounded-xl pm-skeleton" />
          <div className="h-12 rounded-xl pm-skeleton" />
          <div className="h-12 rounded-xl pm-skeleton" />
          <div className="h-12 rounded-xl pm-skeleton" />
        </div>
        <MarketCardSkeleton count={4} />
      </div>
    </div>
  );
}
