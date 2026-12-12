import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import { ApiError, apiFetch, type UserDto } from './api.js';

export interface AuthContextValue {
  user: UserDto | null;
  isLoading: boolean;
  signIn: (input: { email: string; password: string }) => Promise<UserDto>;
  signUp: (input: { name: string; email: string; password: string }) => Promise<UserDto>;
  signOut: () => Promise<void>;
}

const AUTH_ME_QUERY_KEY = ['auth', 'me'] as const;

const AuthContext = createContext<AuthContextValue | null>(null);

async function fetchCurrentUser(): Promise<UserDto | null> {
  try {
    const res = await apiFetch<{ user: UserDto }>('/api/auth/me');
    return res.user;
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      return null;
    }
    throw err;
  }
}

export function AuthProvider({ children }: { children: ReactNode }): ReactNode {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: AUTH_ME_QUERY_KEY,
    queryFn: fetchCurrentUser,
    staleTime: 60_000,
    retry: false,
  });

  const signIn = useCallback(
    async (input: { email: string; password: string }): Promise<UserDto> => {
      const res = await apiFetch<{ user: UserDto }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      queryClient.setQueryData(AUTH_ME_QUERY_KEY, res.user);
      return res.user;
    },
    [queryClient],
  );

  const signUp = useCallback(
    async (input: { name: string; email: string; password: string }): Promise<UserDto> => {
      const res = await apiFetch<{ user: UserDto }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      queryClient.setQueryData(AUTH_ME_QUERY_KEY, res.user);
      return res.user;
    },
    [queryClient],
  );

  const signOut = useCallback(async (): Promise<void> => {
    await apiFetch<void>('/api/auth/logout', { method: 'POST' });
    queryClient.setQueryData(AUTH_ME_QUERY_KEY, null);
    queryClient.removeQueries({ queryKey: ['bookings'] });
    queryClient.removeQueries({ queryKey: ['admin'] });
  }, [queryClient]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: data ?? null,
      isLoading,
      signIn,
      signUp,
      signOut,
    }),
    [data, isLoading, signIn, signUp, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
