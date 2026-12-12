import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeToggle } from '../src/components/ThemeToggle.js';

function mockMatchMedia(matches: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn((query: string) => ({
      matches: query === '(prefers-color-scheme: dark)' ? matches : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe('ThemeToggle', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('dark');
    document.documentElement.style.colorScheme = '';
    mockMatchMedia(false);
  });

  it('ThemeToggle: cycles light → dark → system and persists', async () => {
    localStorage.setItem('tc-theme', 'light');
    const user = userEvent.setup();
    render(<ThemeToggle />);

    const button = screen.getByRole('button', { name: /theme/i });
    expect(button).toHaveAccessibleName(/light/i);
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    await user.click(button);
    expect(localStorage.getItem('tc-theme')).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(button).toHaveAccessibleName(/dark/i);

    await user.click(button);
    expect(localStorage.getItem('tc-theme')).toBe('system');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(button).toHaveAccessibleName(/system/i);

    await user.click(button);
    expect(localStorage.getItem('tc-theme')).toBe('light');
    expect(button).toHaveAccessibleName(/light/i);
  });
});
