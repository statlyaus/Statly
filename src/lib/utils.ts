import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// Teach tailwind-merge the theme's custom radii and shadows (src/index.css `--radius-cut*`,
// `--shadow-hard*`), so a caller's `rounded-none` or `shadow-none` replaces a recipe's instead of
// both being kept. Unregistered, `shadow-hard` reads as a shadow colour.
const twMerge = extendTailwindMerge({
  extend: { theme: { radius: ['cut', 'cut-float'], shadow: ['hard', 'hard-cobalt'] } },
});

/** Joins class names and drops earlier Tailwind classes that a later one overrides. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Capitalizes the first letter of each word in a string.
 * @param str The input string.
 * @returns The capitalized string.
 */
export function capitalizeWords(str: string | null | undefined): string {
  if (!str) return '';
  return str.replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Type guard for fetch AbortError instances from AbortController.
 * Returns true if the error is an Error with name === 'AbortError'.
 */
export function isAbortError(error: unknown): error is Error {
  return error instanceof Error && error.name === 'AbortError';
}
