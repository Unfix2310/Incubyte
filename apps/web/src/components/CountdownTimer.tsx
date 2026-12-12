import type { ReactNode } from 'react';

export interface CountdownTimerProps {
  expiresAt: string;
  serverNow: string;
  onExpire?: () => void;
  onVisibilityResync?: () => void;
}

export function CountdownTimer(_props: CountdownTimerProps): ReactNode {
  throw new Error('not implemented');
}
