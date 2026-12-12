import { CalendarDays, LayoutDashboard, Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { NavLink } from 'react-router';

function adminTabClass({ isActive }: { isActive: boolean }): string {
  return isActive
    ? 'inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent'
    : 'inline-flex min-h-11 items-center gap-2 rounded-lg border border-border-strong bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-low';
}

export function AdminShell({ children }: { children: ReactNode }): ReactNode {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <p className="text-xs font-semibold tracking-wider text-accent-text uppercase">
            Admin console
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Operations & inventory
          </h1>
        </div>

        <nav aria-label="Admin navigation" className="flex flex-wrap items-center gap-2">
          <NavLink to="/admin" end className={adminTabClass}>
            <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
            Overview
          </NavLink>
          <NavLink to="/admin/events" end className={adminTabClass}>
            <CalendarDays className="h-4 w-4" aria-hidden="true" />
            Events
          </NavLink>
          <NavLink to="/admin/events/new" className={adminTabClass}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            New event
          </NavLink>
        </nav>
      </div>

      {children}
    </div>
  );
}
