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
          <p className="font-mono-meta text-xs tracking-wide text-[var(--muted)] uppercase">
            Display Error
          </p>
          <h2 className="font-editorial mt-2 text-2xl font-normal tracking-tight text-[var(--ink)]">
            Something went wrong
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
            A display component failed to render. Reload the page to continue.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="pill-primary mt-6"
          >
            Reload Page
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
