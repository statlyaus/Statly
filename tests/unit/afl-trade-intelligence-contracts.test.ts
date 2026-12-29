import { describe, expect, it } from 'vitest';

import { aflTradePublicHrefSchema } from '@/types/aflTradeIntelligence';

describe('AFL trade-intelligence shared contracts', () => {
  it('accepts only same-site public paths', () => {
    expect(aflTradePublicHrefSchema.safeParse('/draft/trades/methodology').success).toBe(true);
    for (const href of [
      '//attacker.example',
      '/\\attacker.example',
      '/path\\redirect',
      '/bad path',
    ]) {
      expect(aflTradePublicHrefSchema.safeParse(href).success).toBe(false);
    }
  });
});
