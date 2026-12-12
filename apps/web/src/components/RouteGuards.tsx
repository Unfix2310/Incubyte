import type { ReactNode } from 'react';

export function safeNextPath(_raw: string | null): string {
  throw new Error('not implemented');
}

export function RequireAuth(_props: { children?: ReactNode }): ReactNode {
  throw new Error('not implemented');
}

export function RequireAdmin(_props: { children?: ReactNode }): ReactNode {
  throw new Error('not implemented');
}

export function ForbiddenPage(): ReactNode {
  throw new Error('not implemented');
}

export function NotFoundPage(): ReactNode {
  throw new Error('not implemented');
}
