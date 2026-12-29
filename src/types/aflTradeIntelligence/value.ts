import { z } from 'zod';

export const AFL_TRADE_VALUATION_VIEWS = ['at_trade', 'realized', 'remaining', 'current'] as const;

export const aflTradeValuationViewSchema = z.enum(AFL_TRADE_VALUATION_VIEWS);

export type AflTradeValuationView = z.infer<typeof aflTradeValuationViewSchema>;
