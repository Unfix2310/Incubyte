import type { ReactNode } from 'react';
import type { EventDto } from '../../lib/api.js';

export interface AddSeatsDialogProps {
  event: EventDto | null;
  onClose: () => void;
}

export function AddSeatsDialog(_props: AddSeatsDialogProps): ReactNode {
  throw new Error('not implemented');
}
