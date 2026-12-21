"use client";

import React from "react";

interface ErrorBoundaryState {
  hasError: boolean;
}

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  public static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  public override render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="editorial-panel mx-auto my-16 max-w-lg p-8 text-center"
        >
          <p className="font-mono-meta text-xs tracking-wide text-[var(--muted)]">
            Status tampilan
          </p>
          <h2 className="font-editorial mt-2 text-2xl font-normal tracking-tight text-[var(--ink)]">
            Tampilan mengalami kendala
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
            Sebagian komponen gagal dimuat. Muat ulang halaman untuk melanjutkan membaca lirikmu.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="pill-primary mt-6"
          >
            Muat ulang halaman
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
