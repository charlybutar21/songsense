"use client";

export function ReadingSkeleton({ label }: { readonly label: string }) {
  return (
    <section
      aria-busy="true"
      aria-live="polite"
      className="mx-auto w-full max-w-2xl rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 sm:p-10"
    >
      <p className="text-sm font-medium text-[var(--ink-muted)]">{label}</p>

      <div className="mt-6 border-b border-[var(--border-subtle)] pb-6">
        <div className="skeleton-bar h-8 w-2/3" />
        <div className="skeleton-bar mt-3 h-4 w-1/3" />
      </div>

      <div className="mt-8 space-y-6">
        {[1, 2, 3, 4].map((group) => (
          <div key={group} className="space-y-2.5">
            <div className="skeleton-bar h-5 w-4/5" />
            <div className="skeleton-bar h-4 w-3/4" />
          </div>
        ))}
      </div>

      <div className="mt-10 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-5">
        <div className="skeleton-bar h-5 w-1/2" />
        <div className="skeleton-bar mt-3 h-4 w-full" />
        <div className="skeleton-bar mt-2 h-4 w-5/6" />
      </div>
    </section>
  );
}

export function HistoryListSkeleton() {
  return (
    <div aria-busy="true" aria-label="Memuat riwayat lagu" className="space-y-2.5 px-3 py-2">
      {[1, 2, 3, 4, 5].map((item) => (
        <div
          key={item}
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
        >
          <div className="skeleton-bar h-4 w-3/4" />
          <div className="skeleton-bar mt-2 h-3 w-1/2" />
        </div>
      ))}
    </div>
  );
}
