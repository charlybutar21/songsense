"use client";

export function ReadingSkeleton({ label }: { readonly label: string }) {
  return (
    <section aria-busy="true" aria-live="polite" className="mx-auto w-full max-w-3xl py-2">
      <p className="font-mono-meta text-xs tracking-wide text-[var(--muted)]">{label}</p>

      <div className="mt-6 border-b border-[var(--line)] pb-6">
        <div className="skeleton-bar h-10 w-3/5" />
        <div className="skeleton-bar mt-3 ml-8 h-9 w-2/5" />
      </div>

      <div className="mt-8 space-y-7">
        {[1, 2, 3, 4].map((group) => (
          <div key={group} className="space-y-2.5">
            <div className="skeleton-bar h-5 w-4/5" />
            <div className="skeleton-bar h-4 w-3/4" />
          </div>
        ))}
      </div>

      <div className="editorial-panel mt-12 p-7">
        <div className="skeleton-bar h-6 w-1/2 bg-[var(--paper)]" />
        <div className="skeleton-bar mt-4 h-4 w-full bg-[var(--paper)]" />
        <div className="skeleton-bar mt-2 h-4 w-5/6 bg-[var(--paper)]" />
      </div>
    </section>
  );
}

export function HistoryListSkeleton() {
  return (
    <div aria-busy="true" aria-label="Memuat riwayat lagu" className="space-y-3 px-2 py-2">
      {[1, 2, 3, 4, 5].map((item) => (
        <div key={item} className="border-b border-[var(--line)] pb-3">
          <div className="skeleton-bar h-4 w-3/4" />
          <div className="skeleton-bar mt-2 h-3 w-1/2" />
        </div>
      ))}
    </div>
  );
}
