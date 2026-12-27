import 'server-only';

import {
  normalizeExtractedMigrationResult,
  type ExtractedMigrationResult,
} from '@/lib/leagues/migrationImport';
import { logger } from '@/lib/logger';

export const MAX_SCREENSHOT_BYTES = 4 * 1024 * 1024;
const MAX_DATA_URL_CHARS = Math.ceil((MAX_SCREENSHOT_BYTES * 4) / 3) + 128;
const DEFAULT_GEMINI_VISION_MODEL = 'gemini-2.5-flash';
const MODEL_ID_PATTERN = /^[a-zA-Z0-9._-]{3,80}$/;
const VISION_TIMEOUT_MS = 15_000;

export const SCREENSHOT_IMPORT_UNAVAILABLE_MESSAGE =
  'Screenshot import is not configured right now. Paste your team list instead.';

export type AllowedScreenshotMime = 'image/png' | 'image/jpeg' | 'image/webp';

export type MigrationScreenshotErrorCode =
  | 'INVALID_IMAGE'
  | 'IMAGE_TOO_LARGE'
  | 'SCREENSHOT_IMPORT_UNAVAILABLE'
  | 'UPSTREAM_ERROR'
  | 'NO_TEAMS_FOUND';

export class MigrationScreenshotError extends Error {
  constructor(
    public readonly code: MigrationScreenshotErrorCode,
    message: string,
    public readonly status: 400 | 413 | 422 | 502 | 503
  ) {
    super(message);
    this.name = 'MigrationScreenshotError';
  }
}

function matchesMagicBytes(mimeType: AllowedScreenshotMime, buffer: Buffer): boolean {
  if (mimeType === 'image/png') {
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }
  if (mimeType === 'image/jpeg') {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  return (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  );
}

export function decodeValidatedScreenshotDataUrl(imageDataUrl: unknown): {
  mimeType: AllowedScreenshotMime;
  base64Data: string;
} {
  if (typeof imageDataUrl !== 'string' || !imageDataUrl.trim()) {
    throw new MigrationScreenshotError(
      'INVALID_IMAGE',
      'Upload a PNG, JPEG, or WebP screenshot.',
      400
    );
  }

  const trimmed = imageDataUrl.trim();
  if (trimmed.length > MAX_DATA_URL_CHARS) {
    throw new MigrationScreenshotError(
      'IMAGE_TOO_LARGE',
      'That screenshot is over 4 MB. Crop closer to the ladder or paste the team list.',
      413
    );
  }

  const headerMatch = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(trimmed);
  if (!headerMatch) {
    throw new MigrationScreenshotError(
      'INVALID_IMAGE',
      'Upload a PNG, JPEG, or WebP screenshot.',
      400
    );
  }

  const mimeType = headerMatch[1] as AllowedScreenshotMime;
  const base64Data = headerMatch[2]!.replace(/\s+/g, '');
  if (!base64Data || base64Data.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64Data)) {
    throw new MigrationScreenshotError(
      'INVALID_IMAGE',
      'That image file looks corrupted. Try another screenshot or paste the team list.',
      400
    );
  }

  const buffer = Buffer.from(base64Data, 'base64');
  if (buffer.byteLength === 0) {
    throw new MigrationScreenshotError(
      'INVALID_IMAGE',
      'Upload a PNG, JPEG, or WebP screenshot.',
      400
    );
  }
  if (buffer.byteLength > MAX_SCREENSHOT_BYTES) {
    throw new MigrationScreenshotError(
      'IMAGE_TOO_LARGE',
      'That screenshot is over 4 MB. Crop closer to the ladder or paste the team list.',
      413
    );
  }
  if (!matchesMagicBytes(mimeType, buffer)) {
    throw new MigrationScreenshotError(
      'INVALID_IMAGE',
      'That file does not match a valid PNG, JPEG, or WebP image.',
      400
    );
  }

  return { mimeType, base64Data };
}

const EXTRACTION_PROMPT = [
  'Extract fantasy AFL league details from this ladder, standings, or team list screenshot (from AFL Fantasy Draft, SuperCoach Draft, Ultimate Footy, Keeper League, or a spreadsheet).',
  'Return JSON matching the schema:',
  '- leagueName: the fantasy competition/league title if visible, otherwise null (do not return generic labels like "Ladder" or "Standings").',
  '- teams: ordered by ladder rank (or top-to-bottom if unranked), each with:',
  '  - rank: 1-based ladder position integer if a ladder rank is shown, otherwise null.',
  '  - teamName: the fantasy team name only (exclude rank numbers, W-L-D records, percentage, and total points).',
  '  - coachName: the coach/manager display name if shown alongside the team, otherwise null.',
].join('\n');

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    leagueName: { type: 'STRING', nullable: true },
    teams: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          rank: { type: 'INTEGER', nullable: true },
          teamName: { type: 'STRING' },
          coachName: { type: 'STRING', nullable: true },
        },
        required: ['teamName'],
      },
    },
  },
  required: ['teams'],
} as const;

function extractJsonText(payload: unknown): { text: string | null; finishReason: string | null } {
  const firstCandidate = (
    payload as {
      candidates?: Array<{
        finishReason?: unknown;
        content?: { parts?: Array<{ text?: unknown; thought?: unknown }> };
      }>;
    } | null
  )?.candidates?.[0];
  const finishReason =
    typeof firstCandidate?.finishReason === 'string' ? firstCandidate.finishReason : null;
  const rawText = firstCandidate?.content?.parts?.find(
    (part) => typeof part.text === 'string' && !part.thought
  )?.text as string | undefined;
  if (!rawText) return { text: null, finishReason };
  return {
    text: rawText
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim(),
    finishReason,
  };
}

export interface ParseMigrationScreenshotDependencies {
  apiKey?: string;
  model?: string;
  fetchFn?: typeof fetch;
}

export async function parseMigrationScreenshot(
  imageDataUrl: unknown,
  dependencies: ParseMigrationScreenshotDependencies = {}
): Promise<ExtractedMigrationResult> {
  const { mimeType, base64Data } = decodeValidatedScreenshotDataUrl(imageDataUrl);

  const apiKey = (
    dependencies.apiKey !== undefined ? dependencies.apiKey : (process.env.GEMINI_API_KEY ?? '')
  ).trim();
  if (!apiKey) {
    throw new MigrationScreenshotError(
      'SCREENSHOT_IMPORT_UNAVAILABLE',
      SCREENSHOT_IMPORT_UNAVAILABLE_MESSAGE,
      503
    );
  }

  const rawModel = (
    dependencies.model ??
    process.env.GEMINI_VISION_MODEL ??
    DEFAULT_GEMINI_VISION_MODEL
  ).trim();
  const model = MODEL_ID_PATTERN.test(rawModel) ? rawModel : DEFAULT_GEMINI_VISION_MODEL;
  const fetchFn = dependencies.fetchFn ?? globalThis.fetch;

  let response: Response;
  try {
    response = await fetchFn(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        signal: AbortSignal.timeout(VISION_TIMEOUT_MS),
        body: JSON.stringify({
          contents: [
            {
              parts: [{ text: EXTRACTION_PROMPT }, { inlineData: { mimeType, data: base64Data } }],
            },
          ],
          generationConfig: {
            temperature: 0,
            maxOutputTokens: 4096,
            responseMimeType: 'application/json',
            responseSchema: RESPONSE_SCHEMA,
            ...(model.startsWith('gemini-2.5-flash')
              ? { thinkingConfig: { thinkingBudget: 0 } }
              : {}),
          },
        }),
      }
    );
  } catch (error) {
    logger.warn('Gemini migration screenshot request threw', {
      model,
      reason: error instanceof Error ? error.name : 'unknown',
    });
    throw new MigrationScreenshotError(
      'UPSTREAM_ERROR',
      'Could not read that screenshot right now. Try again or paste your team list instead.',
      502
    );
  }

  if (!response.ok) {
    logger.warn('Gemini migration screenshot request returned non-OK status', {
      model,
      status: response.status,
    });
    throw new MigrationScreenshotError(
      'UPSTREAM_ERROR',
      'Could not read that screenshot right now. Try again or paste your team list instead.',
      502
    );
  }

  const jsonPayload = await response.json().catch(() => null);
  const { text: rawJsonText, finishReason } = extractJsonText(jsonPayload);
  if (!rawJsonText) {
    logger.warn('Gemini migration screenshot response contained no text candidate', {
      model,
      finishReason,
    });
    throw new MigrationScreenshotError(
      'NO_TEAMS_FOUND',
      'No fantasy team names were spotted in that screenshot. Try cropping closer to the ladder or paste the team list instead.',
      422
    );
  }

  let parsedObject: unknown;
  try {
    parsedObject = JSON.parse(rawJsonText);
  } catch {
    logger.warn('Gemini migration screenshot returned malformed JSON', {
      model,
      finishReason,
    });
    throw new MigrationScreenshotError(
      'UPSTREAM_ERROR',
      'Could not read that screenshot cleanly. Try cropping closer to the ladder or paste the team list instead.',
      502
    );
  }

  const normalized = normalizeExtractedMigrationResult(parsedObject);
  if (normalized.slots.length === 0) {
    throw new MigrationScreenshotError(
      'NO_TEAMS_FOUND',
      'No fantasy team names were spotted in that screenshot. Try cropping closer to the ladder or paste the team list instead.',
      422
    );
  }

  return normalized;
}
