import type { EventAvailability } from '@ticketcraft/shared';
import { AlertCircle, CheckCircle2, Clock, Flame, XCircle } from 'lucide-react';
import type { ReactNode } from 'react';

export interface AvailabilityBadgeProps {
  availability: EventAvailability;
  seatsAvailable?: number;
}

export function AvailabilityBadge({
  availability,
  seatsAvailable,
}: AvailabilityBadgeProps): ReactNode {
  switch (availability) {
    case 'available': {
      const label = seatsAvailable !== undefined ? `${seatsAvailable} seats left` : 'Available';
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-success/30 bg-success/10 px-2.5 py-0.5 text-xs font-semibold text-success tabular-nums">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          {label}
        </span>
      );
    }
    case 'few_left': {
      const label = seatsAvailable !== undefined ? `Only ${seatsAvailable} left` : 'Few seats left';
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-warning/35 bg-warning/10 px-2.5 py-0.5 text-xs font-semibold text-warning tabular-nums">
          <Flame className="h-3.5 w-3.5" aria-hidden="true" />
          {label}
        </span>
      );
    }
    case 'coming_soon':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border-strong bg-surface-low px-2.5 py-0.5 text-xs font-semibold text-ink">
          <Clock className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
          Coming soon
        </span>
      );
    case 'sold_out':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-danger/35 bg-danger/10 px-2.5 py-0.5 text-xs font-semibold text-danger">
          <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
          Sold out
        </span>
      );
    case 'started':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-high px-2.5 py-0.5 text-xs font-semibold text-muted">
          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
          Closed
        </span>
      );
  }
}
