import { Sun } from 'lucide-react';

export function ThemeToggle() {
  return (
    <button
      type="button"
      aria-label="Theme toggle"
      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-border px-3 py-2 text-sm font-medium text-ink"
    >
      <Sun className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}
