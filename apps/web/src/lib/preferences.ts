const CITY_PREFERENCE_KEY = 'tc-city';

export function getPreferredCity(): string | null {
  try {
    const value = localStorage.getItem(CITY_PREFERENCE_KEY);
    return value && value.trim().length > 0 ? value : null;
  } catch {
    return null;
  }
}

export function setPreferredCity(city: string): void {
  try {
    const trimmed = city.trim();
    if (trimmed) {
      localStorage.setItem(CITY_PREFERENCE_KEY, trimmed);
    } else {
      localStorage.removeItem(CITY_PREFERENCE_KEY);
    }
  } catch {
    // Ignore blocked storage in restricted browser contexts
  }
}

export function clearPreferredCity(): void {
  try {
    localStorage.removeItem(CITY_PREFERENCE_KEY);
  } catch {
    // Ignore blocked storage in restricted browser contexts
  }
}
