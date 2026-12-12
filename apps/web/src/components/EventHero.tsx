import type { ReactNode } from 'react';
import type { EventDto } from '../lib/api.js';

export interface EventHeroProps {
  event: EventDto | null | undefined;
  hidden?: boolean;
}

export function EventHero(_props: EventHeroProps): ReactNode {
  throw new Error('not implemented');
}
