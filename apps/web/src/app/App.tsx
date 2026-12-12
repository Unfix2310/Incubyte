import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, Suspense, useState, type ReactNode } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router';
import { AppShell } from '../components/AppShell.js';
import {
  ForbiddenPage,
  NotFoundPage,
  RequireAdmin,
  RequireAuth,
} from '../components/RouteGuards.js';
import { ToastProvider } from '../components/ui/Toast.js';
import { AuthProvider } from '../lib/auth.js';
import DiscoveryPage from '../pages/DiscoveryPage.js';

const LoginPage = lazy(() => import('../pages/LoginPage.js'));
const RegisterPage = lazy(() => import('../pages/RegisterPage.js'));
const EventDetailPage = lazy(() => import('../pages/EventDetailPage.js'));
const BookingConfirmationPage = lazy(() => import('../pages/BookingConfirmationPage.js'));
const CheckoutPage = lazy(() => import('../pages/CheckoutPage.js'));
const MyBookingsPage = lazy(() => import('../pages/MyBookingsPage.js'));
const AdminDashboardPage = lazy(() => import('../pages/admin/AdminDashboardPage.js'));
const AdminEventsPage = lazy(() => import('../pages/admin/AdminEventsPage.js'));
const AdminEventFormPage = lazy(() => import('../pages/admin/AdminEventFormPage.js'));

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
                  <Route path="/" element={<DiscoveryPage />} />
                  <Route path="/events/:id" element={<EventDetailPage />} />
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/register" element={<RegisterPage />} />
                  <Route element={<RequireAuth />}>
                    <Route path="/my-bookings" element={<MyBookingsPage />} />
                    <Route path="/bookings/:id" element={<BookingConfirmationPage />} />
                    <Route path="/checkout/:reservationId" element={<CheckoutPage />} />
                  </Route>
                  <Route element={<RequireAdmin />}>
                    <Route path="/admin" element={<AdminDashboardPage />} />
                    <Route path="/admin/events" element={<AdminEventsPage />} />
                    <Route path="/admin/events/new" element={<AdminEventFormPage />} />
                    <Route path="/admin/events/:id/edit" element={<AdminEventFormPage />} />
                  </Route>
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
