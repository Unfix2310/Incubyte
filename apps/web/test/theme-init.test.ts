import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const THEME_INIT_PATH = path.resolve(import.meta.dirname, '..', 'public/theme-init.js');

function runThemeInit(opts: {
  stored?: string | null;
  storageThrows?: boolean;
  systemDark?: boolean;
}) {
  const code = fs.readFileSync(THEME_INIT_PATH, 'utf8');
  const classes = new Set<string>();
  const style: Record<string, string> = {};

  const context = {
    document: {
      documentElement: {
        classList: {
          toggle: (name: string, force?: boolean) => {
            if (force === undefined) {
              if (classes.has(name)) classes.delete(name);
              else classes.add(name);
            } else if (force) {
              classes.add(name);
            } else {
              classes.delete(name);
            }
          },
          add: (name: string) => classes.add(name),
          remove: (name: string) => classes.delete(name),
          contains: (name: string) => classes.has(name),
        },
        style,
      },
    },
    localStorage: {
      getItem: vi.fn(() => {
        if (opts.storageThrows) {
          throw new Error('SecurityError');
        }
        return opts.stored ?? null;
      }),
    },
    window: {
      matchMedia: vi.fn((query: string) => ({
        matches: query === '(prefers-color-scheme: dark)' ? Boolean(opts.systemDark) : false,
      })),
    },
    matchMedia: vi.fn((query: string) => ({
      matches: query === '(prefers-color-scheme: dark)' ? Boolean(opts.systemDark) : false,
    })),
  };

  vm.runInNewContext(code, context);
  return { classes, style, size: Buffer.byteLength(code, 'utf8') };
}

describe('theme-init.js', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('theme-init: applies stored preference before paint; falls back to system; survives blocked storage', () => {
    const darkStored = runThemeInit({ stored: 'dark', systemDark: false });
    expect(darkStored.size).toBeLessThan(400);
    expect(darkStored.classes.has('dark')).toBe(true);
    expect(darkStored.style.colorScheme).toBe('dark');

    const lightStored = runThemeInit({ stored: 'light', systemDark: true });
    expect(lightStored.classes.has('dark')).toBe(false);
    expect(lightStored.style.colorScheme).toBe('light');

    const systemFallbackDark = runThemeInit({ stored: 'system', systemDark: true });
    expect(systemFallbackDark.classes.has('dark')).toBe(true);
    expect(systemFallbackDark.style.colorScheme).toBe('dark');

    const unsetFallbackLight = runThemeInit({ stored: null, systemDark: false });
    expect(unsetFallbackLight.classes.has('dark')).toBe(false);
    expect(unsetFallbackLight.style.colorScheme).toBe('light');

    const blockedStorage = runThemeInit({ storageThrows: true, systemDark: true });
    expect(blockedStorage.classes.has('dark')).toBe(true);
    expect(blockedStorage.style.colorScheme).toBe('dark');
  });
});
