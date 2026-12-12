import { ShieldAlert, Ticket } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '../lib/auth.js';

export function safeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) {
    return '/';
  }
  return raw;
}

function AuthLoadingFallback(): ReactNode {
  return (
    <div
      role="status"
      aria-live="polite"
      className="mx-auto max-w-md rounded-xl border border-border bg-surface p-8 text-center text-sm text-muted"
    >
      Checking your session…
    </div>
  );
}

export function ForbiddenPage(): ReactNode {
  return (
    <section className="mx-auto max-w-lg rounded-2xl border border-border bg-surface p-8 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-danger/10 text-danger">
        <ShieldAlert className="h-6 w-6" aria-hidden="true" />
      </div>
      <h1 className="mt-4 font-display text-2xl font-bold text-ink">403 · Access Forbidden</h1>
      <p className="mt-2 text-sm text-muted">You do not have permission to open this admin area.</p>
      <div className="mt-6 flex justify-center">
        <Link
          to="/"
          className="inline-flex min-h-11 items-center rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
        >
          Back to events
        </Link>
      </div>
    </section>
  );
}

export function NotFoundPage(): ReactNode {
  return (
    <section className="mx-auto max-w-lg rounded-2xl border border-border bg-surface p-8 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-surface-low text-muted">
        <Ticket className="h-6 w-6" aria-hidden="true" />
      </div>
      <h1 className="mt-4 font-display text-2xl font-bold text-ink">404 · Page Not Found</h1>
      <p className="mt-2 text-sm text-muted">
        The page you are looking for does not exist or may have moved.
      </p>
      <div className="mt-6 flex justify-center">
        <Link
          to="/"
          className="inline-flex min-h-11 items-center rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
        >
          Discover events
        </Link>
      </div>
    </section>
  );
}

export function RequireAuth({ children }: { children?: ReactNode }): ReactNode {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <AuthLoadingFallback />;
  }

  if (!user) {
    const next = encodeURIComponent(`${location.pathname}${location.search}`);
    return <Navigate to={`/login?next=${next}`} replace />;
  }

  return children ?? <Outlet />;
}

export function RequireAdmin({ children }: { children?: ReactNode }): ReactNode {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <AuthLoadingFallback />;
  }

  if (!user) {
    const next = encodeURIComponent(`${location.pathname}${location.search}`);
    return <Navigate to={`/login?next=${next}`} replace />;
  }

  if (user.role !== 'admin') {
    return <ForbiddenPage />;
  }

  return children ?? <Outlet />;
}
