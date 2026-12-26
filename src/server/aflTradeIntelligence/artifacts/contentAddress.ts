import { hash } from 'node:crypto';

import { z } from 'zod';

export type AflTradeCanonicalJsonValue =
  | null
  | boolean
  | number
  | string
  | AflTradeCanonicalJsonValue[]
  | { [key: string]: AflTradeCanonicalJsonValue };

export const aflTradeSha256Schema = z.string().regex(/^[a-f0-9]{64}$/);

function assertPlainObject(value: object): asserts value is Record<string, unknown> {
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new TypeError('Canonical JSON accepts only arrays and plain objects.');
  }
}

/** Object keys in UTF-16 code unit order, which is also the default sort order. */
function sortedKeys(value: object): string[] {
  const keys = Object.keys(value);
  for (let index = 1; index < keys.length; index += 1) {
    if (keys[index - 1]! > keys[index]!) return keys.sort();
  }
  return keys;
}

// The same few hundred field names make up nearly every document, so their quoted form is kept. The cap
// bounds it when a document is keyed by data, such as player ids.
const quotedKeys = new Map<string, string>();
const QUOTED_KEY_LIMIT = 5_000;

function quotedKey(key: string): string {
  const known = quotedKeys.get(key);
  if (known !== undefined) return known;
  const quoted = `${JSON.stringify(key)}:`;
  if (quotedKeys.size < QUOTED_KEY_LIMIT) quotedKeys.set(key, quoted);
  return quoted;
}

// Every content address is checked through here, often many times over one large graph, so this avoids
// temporary arrays and hashed look-ups. `ancestors` is the path from the root to `value`; it is short,
// so scanning it is cheaper than a set.
function canonicalize(value: unknown, ancestors: object[]): string {
  if (typeof value === 'string') return JSON.stringify(value);
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new TypeError('Canonical JSON does not accept non-finite numbers.');
    }
    return String(value);
  }
  if (typeof value !== 'object') {
    throw new TypeError('Canonical JSON does not accept undefined, bigint, symbols, or functions.');
  }
  if (ancestors.includes(value)) throw new TypeError('Canonical JSON does not accept cycles.');

  ancestors.push(value);
  let json: string;
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      if (!(index in value)) throw new TypeError('Canonical JSON does not accept sparse arrays.');
    }
    json = '[';
    for (let index = 0; index < value.length; index += 1) {
      if (index > 0) json += ',';
      json += canonicalize(value[index], ancestors);
    }
    json += ']';
  } else {
    assertPlainObject(value);
    json = '{';
    let first = true;
    for (const key of sortedKeys(value)) {
      if (first) first = false;
      else json += ',';
      json += quotedKey(key);
      json += canonicalize(value[key], ancestors);
    }
    json += '}';
  }
  ancestors.pop();
  return json;
}

/**
 * Produces deterministic JSON for the deliberately narrow JSON value domain used by immutable AFL
 * trade-intelligence artifacts. It is an integrity primitive, not proof of authority or authorship.
 */
export function canonicalizeAflTradeJson(value: unknown): string {
  return canonicalize(value, []);
}

export function canonicalizeAndSha256AflTradeJson(value: unknown): {
  canonicalJson: string;
  sha256: string;
} {
  const canonicalJson = canonicalizeAflTradeJson(value);
  return {
    canonicalJson,
    sha256: hash('sha256', canonicalJson, 'hex'),
  };
}

export function sha256AflTradeCanonicalJson(value: unknown): string {
  return canonicalizeAndSha256AflTradeJson(value).sha256;
}

export function createAflTradeContentAddress(prefix: string, content: unknown): string {
  if (!/^[a-z][a-z0-9-]*$/.test(prefix)) {
    throw new TypeError(
      'Content-address prefixes must use lowercase letters, digits, and hyphens.'
    );
  }
  return `${prefix}:${sha256AflTradeCanonicalJson(content)}`;
}

export function aflTradeContentAddressedIdSchema(prefix: string) {
  if (!/^[a-z][a-z0-9-]*$/.test(prefix)) {
    throw new TypeError(
      'Content-address prefixes must use lowercase letters, digits, and hyphens.'
    );
  }
  return z.string().regex(new RegExp(`^${prefix}:[a-f0-9]{64}$`));
}

export function isAflTradeContentAddress(
  prefix: string,
  identifier: string,
  content: unknown
): boolean {
  return identifier === createAflTradeContentAddress(prefix, content);
}

export function addAflTradeContentAddressIssue(
  prefix: string,
  identifier: string,
  content: unknown,
  context: z.RefinementCtx,
  path: (string | number)[]
) {
  try {
    if (!isAflTradeContentAddress(prefix, identifier, content)) {
      context.addIssue({
        code: 'custom',
        path,
        message: `Identifier must equal the canonical ${prefix} content address.`,
      });
    }
  } catch (error) {
    context.addIssue({
      code: 'custom',
      path,
      message: error instanceof Error ? error.message : 'Content cannot be canonically hashed.',
    });
  }
}
