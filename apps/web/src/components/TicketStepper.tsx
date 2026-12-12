import type { ReactNode } from 'react';

export interface TicketStepperProps {
  value: number;
  min?: number;
  max: number;
  disabled?: boolean;
  onChange: (next: number) => void;
}

export function TicketStepper(_props: TicketStepperProps): ReactNode {
  throw new Error('not implemented');
}
