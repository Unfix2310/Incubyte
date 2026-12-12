export type ThemePreference = 'light' | 'dark' | 'system';

const STORAGE_KEY = 'tc-theme';
const CYCLE_ORDER: readonly ThemePreference[] = ['light', 'dark', 'system'];

export function getStoredTheme(): ThemePreference {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    if (value === 'light' || value === 'dark' || value === 'system') {
      return value;
    }
  } catch {
    // Ignore blocked storage in restricted contexts
  }
  return 'system';
}

export function setStoredTheme(preference: ThemePreference): void {
  try {
    localStorage.setItem(STORAGE_KEY, preference);
  } catch {
    // Ignore blocked storage in restricted contexts
  }
}

export function resolveDarkMode(preference: ThemePreference): boolean {
  if (preference === 'dark') return true;
  if (preference === 'light') return false;
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  );
}

export function applyTheme(preference: ThemePreference): void {
  const isDark = resolveDarkMode(preference);
  const root = document.documentElement;
  root.classList.toggle('dark', isDark);
  root.style.colorScheme = isDark ? 'dark' : 'light';
}

export function nextTheme(current: ThemePreference): ThemePreference {
  const idx = CYCLE_ORDER.indexOf(current);
  return CYCLE_ORDER[(idx + 1) % CYCLE_ORDER.length] ?? 'system';
}
