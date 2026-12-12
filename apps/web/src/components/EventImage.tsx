import type { EventCategory } from '@ticketcraft/shared';
import type { ReactNode } from 'react';

export interface EventImageProps {
  src: string | null;
  category: EventCategory;
  alt: string;
  priority?: boolean;
  className?: string;
}

export function EventImage(_props: EventImageProps): ReactNode {
  throw new Error('not implemented');
}
