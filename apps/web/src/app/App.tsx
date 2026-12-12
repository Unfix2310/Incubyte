import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, Suspense, useState, type ReactNode } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router';
import { AppShell } from '../components/AppShell.js';
import { ForbiddenPage, NotFoundPage } from '../components/RouteGuards.js';
import { ToastProvider } from '../components/ui/Toast.js';
import { AuthProvider } from '../lib/auth.js';

const LoginPage = lazy(() => import('../pages/LoginPage.js'));
const RegisterPage = lazy(() => import('../pages/RegisterPage.js'));

function HomePlaceholder() {
  return (
    <section className="rounded-xl border border-border bg-surface p-6">
      <h1 className="font-display text-2xl font-semibold text-ink">TicketCraft</h1>
      <p className="mt-2 text-sm text-muted">Event discovery and booking platform.</p>
    </section>
  );
}

function RouteFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-xl border border-border bg-surface p-6 text-sm text-muted"
    >
      Loading view…
    </div>
  );
}

export function App(): ReactNode {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: false,
            staleTime: 30_000,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>
            <AppShell>
              <Suspense fallback={<RouteFallback />}>
                <Routes>
                  <Route path="/" element={<HomePlaceholder />} />
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/register" element={<RegisterPage />} />
                  <Route path="/403" element={<ForbiddenPage />} />
                  <Route path="*" element={<NotFoundPage />} />
                </Routes>
              </Suspense>
            </AppShell>
          </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
