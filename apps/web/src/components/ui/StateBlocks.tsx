import { AlertTriangle, Inbox, RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}): ReactNode {
  return (
    <div className="rounded-2xl border border-border bg-surface p-8 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-surface-low text-muted">
        <Inbox className="h-6 w-6" aria-hidden="true" />
      </div>
      <h2 className="mt-4 font-display text-lg font-semibold text-ink">{title}</h2>
      <p className="mt-1.5 text-sm text-muted">{description}</p>
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}): ReactNode {
  return (
    <div role="alert" className="rounded-2xl border border-danger/40 bg-surface p-8 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-danger/10 text-danger">
        <AlertTriangle className="h-6 w-6" aria-hidden="true" />
      </div>
      <h2 className="mt-4 font-display text-lg font-semibold text-ink">{title}</h2>
      <p className="mt-1.5 text-sm text-muted">{message}</p>
      {onRetry && (
        <div className="mt-5 flex justify-center">
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-surface-low focus-visible:outline-2 focus-visible:outline-focus-ring"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Try again
          </button>
        </div>
      )}
    </div>
  );
}

export function CardGridSkeleton({ count = 6 }: { count?: number }): ReactNode {
  return (
    <div
      role="status"
      aria-label="Loading events"
      className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3"
    >
      {Array.from({ length: count }, (_, idx) => (
        <div
          key={idx}
          className="overflow-hidden rounded-2xl border border-border bg-surface"
          aria-hidden="true"
        >
          <div className="aspect-video w-full animate-pulse bg-surface-high" />
          <div className="space-y-3 p-5">
            <div className="h-4 w-24 animate-pulse rounded bg-surface-high" />
            <div className="h-6 w-3/4 animate-pulse rounded bg-surface-high" />
            <div className="h-4 w-1/2 animate-pulse rounded bg-surface-high" />
            <div className="flex justify-between pt-2">
              <div className="h-6 w-20 animate-pulse rounded bg-surface-high" />
              <div className="h-10 w-24 animate-pulse rounded-lg bg-surface-high" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
