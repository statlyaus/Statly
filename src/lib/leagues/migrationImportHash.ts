import {
  normalizeExtractedMigrationResult,
  type ExtractedMigrationResult,
  type RawExtractedMigrationPayload,
} from '@/lib/leagues/migrationImport';

const MAX_IMPORT_HASH_CHARS = 32_768;

function encodeBase64UrlUtf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeBase64UrlUtf8(token: string): string | null {
  if (!token || token.length > MAX_IMPORT_HASH_CHARS || !/^[A-Za-z0-9_-]+$/.test(token)) {
    return null;
  }
  const padded = token.replace(/-/g, '+').replace(/_/g, '/');
  const padRemainder = padded.length % 4;
  if (padRemainder === 1) return null;
  const base64 = padRemainder === 0 ? padded : `${padded}${'='.repeat(4 - padRemainder)}`;

  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/**
 * Encodes a structured league import payload into a `#import=<base64url>` hash fragment for
 * zero-database handoffs from the Statly Companion Chrome Extension to `/leagues/new`.
 */
export function encodeMigrationImportHash(payload: RawExtractedMigrationPayload): string {
  const json = JSON.stringify({
    leagueName: payload.leagueName ?? null,
    teams: Array.isArray(payload.teams) ? payload.teams : [],
  });
  return `#import=${encodeBase64UrlUtf8(json)}`;
}

/**
 * Decodes and sanitizes a `#import=<base64url>` URL hash fragment through
 * `normalizeExtractedMigrationResult`, returning `null` if absent, malformed, or empty.
 */
export function decodeMigrationImportHash(hash: string): ExtractedMigrationResult | null {
  if (typeof hash !== 'string' || !hash || hash.length > MAX_IMPORT_HASH_CHARS) {
    return null;
  }
  const cleanHash = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!cleanHash) return null;

  const params = new URLSearchParams(cleanHash);
  const encoded = params.get('import');
  if (!encoded) return null;

  const jsonText = decodeBase64UrlUtf8(encoded);
  if (!jsonText) return null;

  let rawPayload: unknown;
  try {
    rawPayload = JSON.parse(jsonText);
  } catch {
    return null;
  }

  const normalized = normalizeExtractedMigrationResult(rawPayload);
  if (normalized.slots.length === 0) {
    return null;
  }
  return normalized;
}

const PENDING_IMPORT_STORAGE_KEY = 'statly:pending-migration-import';

/**
 * Stashes a valid `#import=<base64url>` hash in `sessionStorage` so unauthenticated commissioners
 * redirected through `/login` or `/register` keep their imported league teams after signing in.
 */
export function stashPendingMigrationImportHash(hash: string): void {
  if (typeof window === 'undefined' || !decodeMigrationImportHash(hash)) return;
  try {
    window.sessionStorage.setItem(PENDING_IMPORT_STORAGE_KEY, hash);
  } catch {
    // Ignore private-mode storage restrictions.
  }
}

export function consumePendingMigrationImportHash(): ExtractedMigrationResult | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = window.sessionStorage.getItem(PENDING_IMPORT_STORAGE_KEY);
    if (!stored) return null;
    window.sessionStorage.removeItem(PENDING_IMPORT_STORAGE_KEY);
    return decodeMigrationImportHash(stored);
  } catch {
    return null;
  }
}
