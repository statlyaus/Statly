import { Buffer } from 'node:buffer';

import { z } from 'zod';

const postgresUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(4_096)
  .superRefine((value, context) => {
    try {
      const protocol = new URL(value).protocol;
      if (protocol !== 'postgres:' && protocol !== 'postgresql:') throw new Error();
    } catch {
      context.addIssue({ code: 'custom', message: 'A PostgreSQL connection URL is required.' });
    }
  });

const cursorSecretSchema = z
  .string()
  .trim()
  .superRefine((value, context) => {
    const bytes = Buffer.from(value, 'base64');
    if (bytes.byteLength < 32 || bytes.toString('base64') !== value) {
      context.addIssue({
        code: 'custom',
        message: 'A canonical base64 cursor secret of at least 32 bytes is required.',
      });
    }
  })
  .transform((value) => new Uint8Array(Buffer.from(value, 'base64')));

const postgresConfigSchema = z
  .object({
    AFL_TRADE_PUBLIC_READ_MODE: z.literal('postgres'),
    AFL_TRADE_PUBLIC_READ_ENVIRONMENT: z.enum(['test_fixture', 'non_production', 'production']),
    AFL_OUTCOMES_DATABASE_URL: postgresUrlSchema,
    AFL_OUTCOMES_CURSOR_HMAC_SECRET_B64: cursorSecretSchema,
  })
  .transform((value) => ({
    mode: value.AFL_TRADE_PUBLIC_READ_MODE,
    environment: value.AFL_TRADE_PUBLIC_READ_ENVIRONMENT,
    databaseUrl: value.AFL_OUTCOMES_DATABASE_URL,
    cursorSecret: value.AFL_OUTCOMES_CURSOR_HMAC_SECRET_B64,
  }));

export type AflTradePublicReadConfig =
  { readonly mode: 'disabled' } | z.output<typeof postgresConfigSchema>;

export function parseAflTradePublicReadConfig(
  environment: Readonly<Record<string, string | undefined>>
): AflTradePublicReadConfig {
  if (
    environment.AFL_TRADE_PUBLIC_READ_MODE === undefined ||
    environment.AFL_TRADE_PUBLIC_READ_MODE === 'disabled'
  ) {
    return { mode: 'disabled' };
  }

  const parsed = postgresConfigSchema.safeParse(environment);
  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.map((issue) => String(issue.path[0])))]
      .filter(Boolean)
      .sort()
      .join(', ');
    throw new Error(
      `Invalid AFL trade public read configuration${fields.length > 0 ? `: ${fields}` : '.'}`
    );
  }
  return parsed.data;
}
