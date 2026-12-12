import type { EventAvailability } from '@ticketcraft/shared';
import type { ReactNode } from 'react';

export interface AvailabilityBadgeProps {
  availability: EventAvailability;
  seatsAvailable?: number;
}

export function AvailabilityBadge(_props: AvailabilityBadgeProps): ReactNode {
  throw new Error('not implemented');
}
