import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router';
import { AppShell } from '../components/AppShell.js';

function HomeShell() {
  return (
    <AppShell>
      <section className="rounded-xl border border-border bg-surface p-6">
        <h1 className="font-display text-2xl font-semibold text-ink">TicketCraft</h1>
        <p className="mt-2 text-sm text-muted">Event discovery and booking platform.</p>
      </section>
    </AppShell>
  );
}

export function App() {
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
      <BrowserRouter>
        <Routes>
          <Route path="*" element={<HomeShell />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
