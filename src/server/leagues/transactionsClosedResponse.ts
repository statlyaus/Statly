import 'server-only';

import { NextResponse } from 'next/server';

import type { TransactionWindow } from './transactionWindow';

/** The 409 a transaction route answers with while the league's window is closed. */
export function transactionsClosedResponse(
  window: Extract<TransactionWindow, { open: false }>
): NextResponse {
  return NextResponse.json(
    {
      error: window.reason,
      code: window.code,
      ...('closesAt' in window ? { closesAt: window.closesAt } : {}),
    },
    { status: 409 }
  );
}
