import type { ReactNode } from 'react';
import type { UserDto } from './api.js';

export interface AuthContextValue {
  user: UserDto | null;
  isLoading: boolean;
  signIn: (input: { email: string; password: string }) => Promise<UserDto>;
  signUp: (input: { name: string; email: string; password: string }) => Promise<UserDto>;
  signOut: () => Promise<void>;
}

export function AuthProvider(_props: { children: ReactNode }): ReactNode {
  throw new Error('not implemented');
}

export function useAuth(): AuthContextValue {
  throw new Error('not implemented');
}
