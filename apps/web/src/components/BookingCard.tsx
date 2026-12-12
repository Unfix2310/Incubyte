import type { ReactNode } from 'react';
import type { BookingDto } from '../lib/api.js';

export interface BookingCardProps {
  booking: BookingDto;
  onRequestCancel?: (booking: BookingDto) => void;
}

export function BookingCard(_props: BookingCardProps): ReactNode {
  throw new Error('not implemented');
}
