import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { z } from 'zod';

import { commonErrors } from '@/lib/apiResponse';
import { escapeCsvCell as csvEscape } from '@/lib/draftTrades/csv';
import { listDraftTradesByYear } from '@/lib/draftTrades/read';
import { logger } from '@/lib/logger';
import { limitPublicTradeRequest } from '@/server/aflTradeIntelligence/runtime/publicTradeRateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const querySchema = z.object({
  year: z.coerce.number().int().min(1900).max(2100),
  club: z.string().trim().toLowerCase().min(1).optional(),
  type: z.enum(['player', 'pick', 'future_pick']).optional(),
  q: z.string().trim().min(1).max(120).optional(),
});

/** A file name that says which filters shaped the export, safe to put in a header. */
function exportFilename(parts: ReadonlyArray<string | number | undefined>): string {
  const slugs = parts
    .map((part) =>
      String(part ?? '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40)
    )
    .filter(Boolean);
  return `${slugs.join('-')}.csv`;
}

export async function GET(request: NextRequest) {
  const limited = await limitPublicTradeRequest(request);
  if (limited) return limited;
  try {
    const url = new URL(request.url);
    const parsed = querySchema.safeParse({
      year: url.searchParams.get('year'),
      club: url.searchParams.get('club') ?? undefined,
      type: url.searchParams.get('type') ?? undefined,
      q: url.searchParams.get('q') ?? undefined,
    });
    if (!parsed.success) {
      return commonErrors.badRequest('Invalid export query');
    }

    const trades = await listDraftTradesByYear(parsed.data.year, {
      clubSlug: parsed.data.club,
      type: parsed.data.type,
      q: parsed.data.q,
    });

    const lines = [
      [
        'tradeId',
        'year',
        'seqInYear',
        'title',
        'clubNames',
        'partyCount',
        'assetCount',
        'hasPlayers',
        'hasPicks',
        'hasFuturePicks',
      ].join(','),
      ...trades.map((trade) =>
        [
          csvEscape(trade.tradeId),
          csvEscape(trade.year),
          csvEscape(trade.seqInYear),
          csvEscape(trade.title),
          csvEscape(trade.clubNames.join(' | ')),
          csvEscape(trade.partyCount),
          csvEscape(trade.assetCount),
          csvEscape(trade.hasPlayers),
          csvEscape(trade.hasPicks),
          csvEscape(trade.hasFuturePicks),
        ].join(',')
      ),
    ];

    const { year, club, type, q } = parsed.data;
    const filename = exportFilename(['draft-trades', year, club, type, q]);
    return new NextResponse(lines.join('\n'), {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    logger.error('Failed to export draft trades CSV', error);
    return commonErrors.internalServerError('Failed to export draft trades');
  }
}
