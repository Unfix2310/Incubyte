import { Minus, Plus } from 'lucide-react';
import type { ReactNode } from 'react';

export interface TicketStepperProps {
  value: number;
  min?: number;
  max: number;
  disabled?: boolean;
  onChange: (next: number) => void;
}

export function TicketStepper({
  value,
  min = 1,
  max,
  disabled = false,
  onChange,
}: TicketStepperProps): ReactNode {
  const isUnavailable = disabled || max < min;
  const clamped = Math.max(min, Math.min(Math.max(min, max), value));
  const canDecrease = !isUnavailable && clamped > min;
  const canIncrease = !isUnavailable && clamped < max;

  return (
    <div className="inline-flex items-center rounded-xl border border-border-strong bg-surface">
      <button
        type="button"
        aria-label="Decrease tickets"
        disabled={!canDecrease}
        onClick={() => onChange(Math.max(min, clamped - 1))}
        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-l-xl text-ink transition-colors hover:bg-surface-low disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-focus-ring"
      >
        <Minus className="h-4 w-4" aria-hidden="true" />
      </button>

      <span
        aria-live="polite"
        aria-label="Ticket quantity"
        className="min-w-12 px-3 text-center font-display text-base font-bold text-ink tabular-nums"
      >
        {isUnavailable ? 0 : clamped}
      </span>

      <button
        type="button"
        aria-label="Increase tickets"
        disabled={!canIncrease}
        onClick={() => onChange(Math.min(max, clamped + 1))}
        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-r-xl text-ink transition-colors hover:bg-surface-low disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-focus-ring"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
