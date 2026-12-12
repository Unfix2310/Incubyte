import { ChevronDown, LogOut, ShieldCheck, Ticket, User as UserIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router';
import { useAuth } from '../lib/auth.js';
import { ThemeToggle } from './ThemeToggle.js';

export interface AppShellProps {
  children: ReactNode;
}

function navLinkClass({ isActive }: { isActive: boolean }): string {
  return isActive
    ? 'inline-flex min-h-11 items-center border-b-2 border-accent px-1 text-sm font-semibold text-accent-text'
    : 'inline-flex min-h-11 items-center border-b-2 border-transparent px-1 text-sm font-medium text-muted hover:text-ink';
}

export function AppShell({ children }: AppShellProps): ReactNode {
  const { user, isLoading, signOut } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [menuOpen]);

  const handleSignOut = async () => {
    setMenuOpen(false);
    await signOut();
    void navigate('/');
  };

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-accent focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-on-accent"
      >
        Skip to main content
      </a>

      <header className="sticky top-0 z-40 border-b border-border bg-surface">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 px-4 sm:px-6 lg:px-8">
          <Link
            to="/"
            className="inline-flex min-h-14 items-center gap-2 font-display text-lg font-bold tracking-tight text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
          >
            <Ticket className="h-5 w-5 text-accent-text" aria-hidden="true" />
            <span>TicketCraft</span>
          </Link>

          <nav
            aria-label="Primary navigation"
            className="order-3 flex w-full items-center gap-5 border-t border-border md:order-none md:mr-auto md:w-auto md:border-t-0"
          >
            <NavLink to="/" end className={navLinkClass}>
              Discover
            </NavLink>
            <NavLink to="/my-bookings" className={navLinkClass}>
              My Bookings
            </NavLink>
            {user?.role === 'admin' && (
              <NavLink to="/admin" className={navLinkClass}>
                Admin
              </NavLink>
            )}
          </nav>

          <div className="flex items-center gap-2 sm:gap-3">
            <ThemeToggle />

            {!isLoading && !user && (
              <Link
                to="/login"
                className="inline-flex min-h-11 items-center rounded-lg border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-surface-low focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                Sign in
              </Link>
            )}

            {user && (
              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setMenuOpen((prev) => !prev)}
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-low focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                >
                  <span
                    aria-hidden="true"
                    className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-accent text-xs font-bold text-on-accent"
                  >
                    {user.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="sr-only sm:not-sr-only sm:max-w-32 sm:truncate">
                    {user.name}
                  </span>
                  <ChevronDown className="h-4 w-4 text-muted" aria-hidden="true" />
                </button>

                {menuOpen && (
                  <div
                    role="menu"
                    aria-label="Account menu"
                    className="absolute right-0 mt-2 w-56 rounded-xl border border-border bg-surface p-1.5 shadow-lg"
                  >
                    <div className="border-b border-border px-3 py-2">
                      <p className="truncate text-sm font-semibold text-ink">{user.name}</p>
                      <p className="truncate text-xs text-muted">{user.email}</p>
                    </div>
                    <Link
                      role="menuitem"
                      to="/my-bookings"
                      onClick={() => setMenuOpen(false)}
                      className="mt-1 flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 text-sm text-ink hover:bg-surface-low focus-visible:outline-2 focus-visible:outline-focus-ring"
                    >
                      <UserIcon className="h-4 w-4 text-muted" aria-hidden="true" />
                      My Bookings
                    </Link>
                    {user.role === 'admin' && (
                      <Link
                        role="menuitem"
                        to="/admin"
                        onClick={() => setMenuOpen(false)}
                        className="flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 text-sm text-ink hover:bg-surface-low focus-visible:outline-2 focus-visible:outline-focus-ring"
                      >
                        <ShieldCheck className="h-4 w-4 text-muted" aria-hidden="true" />
                        Admin console
                      </Link>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => void handleSignOut()}
                      className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-danger hover:bg-surface-low focus-visible:outline-2 focus-visible:outline-focus-ring"
                    >
                      <LogOut className="h-4 w-4" aria-hidden="true" />
                      Sign out
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {children}
      </main>
    </div>
  );
}
