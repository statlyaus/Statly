export const TRADE_VIEWS = ['inbox', 'sent', 'history', 'review'] as const;
export type TradeView = (typeof TRADE_VIEWS)[number];
