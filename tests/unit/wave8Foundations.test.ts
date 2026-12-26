// @vitest-environment jsdom
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { getPasswordStrengthLabel, validateEmail } from '@/components/auth/authFormValidation';
import { getValueIndicator } from '@/components/matchLogs/matchLogFormat';
import { preferredScrollBehavior, prefersReducedMotion } from '@/lib/motionPreference';

const ROOT = process.cwd();

describe('Wave 8 foundations: app icons, colour, motion and copy', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('ships a web app manifest, 192/512 PNG icons, favicon.ico and a clean favicon.svg', () => {
    const manifest = JSON.parse(readFileSync(join(ROOT, 'public/manifest.json'), 'utf8'));
    expect(manifest.short_name).toBe('Statly');
    expect(manifest.theme_color).toBe('#1a2cff');
    expect(manifest.background_color).toBe('#ffffff');
    expect(manifest.icons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ sizes: '192x192', type: 'image/png' }),
        expect.objectContaining({ sizes: '512x512', type: 'image/png' }),
      ])
    );
    expect(existsSync(join(ROOT, 'public/brand/statly-sherrin-icon-192.png'))).toBe(true);
    expect(existsSync(join(ROOT, 'public/brand/statly-sherrin-icon-512.png'))).toBe(true);
    expect(existsSync(join(ROOT, 'public/favicon.ico'))).toBe(true);

    const svg = readFileSync(join(ROOT, 'public/favicon.svg'), 'utf8');
    expect(svg).not.toContain('feDisplacementMap');
    expect(svg).not.toContain('feTurbulence');
  });

  it('pairs match log value tinting with non-colour indicators', () => {
    expect(getValueIndicator(10.5, 10.0)).toEqual({ symbol: '▲', label: 'Above average' });
    expect(getValueIndicator(9.5, 10.0)).toEqual({ symbol: '▼', label: 'Below average' });
    expect(getValueIndicator(10.1, 10.0)).toBeNull();
    expect(getValueIndicator(undefined, 10.0)).toBeNull();
  });

  it('honours prefers-reduced-motion in JS scroll behaviour', () => {
    const originalMatchMedia = window.matchMedia;
    try {
      Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        writable: true,
        value: vi.fn((query: string) => ({
          matches: query === '(prefers-reduced-motion: reduce)',
          media: query,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        })),
      });
      expect(prefersReducedMotion()).toBe(true);
      expect(preferredScrollBehavior()).toBe('auto');

      Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        writable: true,
        value: vi.fn((query: string) => ({
          matches: false,
          media: query,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        })),
      });
      expect(prefersReducedMotion()).toBe(false);
      expect(preferredScrollBehavior()).toBe('smooth');
    } finally {
      Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        writable: true,
        value: originalMatchMedia,
      });
    }
  });

  it('uses plain sentence-case auth validation copy without unused colour classes', () => {
    expect(validateEmail('not-an-email')).toEqual({
      isValid: false,
      message: 'Enter a valid email address',
    });
    expect(getPasswordStrengthLabel(10)).toEqual({ label: 'Very weak' });
    expect('color' in getPasswordStrengthLabel(10)).toBe(false);
  });
});
