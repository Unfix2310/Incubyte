import type { ReactNode } from 'react';
import type { EventDto } from '../lib/api.js';

export interface EventCardProps {
  event: EventDto;
}

export function EventCard(_props: EventCardProps): ReactNode {
  throw new Error('not implemented');
}
