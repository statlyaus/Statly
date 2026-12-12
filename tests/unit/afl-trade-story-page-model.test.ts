import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  calloutText,
  clampLines,
  scarfPanelTitle,
  surname,
  wrapText,
} from '@/components/aflTradeStory/scarfTimeline';
import { clubList } from '@/components/aflTradeStory/tradeTitle';
import type { AflTradePageBidShare } from '@/components/aflTradeStory/tradePageModel';
import {
  clubSquare,
  clubStyle,
  formatPav,
  formatSigned,
  inSentence,
  inkOn,
  nameList,
  ordinal,
  pickLabelText,
  shareSubject,
  tradeHash,
  tradeIdFromHash,
  tradeStoryHref,
} from '@/components/aflTradeStory/tradePageModel';

const CLUBS = [
  'Adelaide',
  'Brisbane',
  'Carlton',
  'Collingwood',
  'Essendon',
  'Fremantle',
  'Geelong',
  'Gold Coast',
  'GWS',
  'Hawthorn',
  'Melbourne',
  'North Melbourne',
  'Port Adelaide',
  'Richmond',
  'St Kilda',
  'Sydney',
  'West Coast',
  'Western Bulldogs',
];

function contrast(left: string, right: string): number {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((at) => {
      const channel = parseInt(hex.slice(at, at + 2), 16) / 255;
      return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const [high, low] = [luminance(left), luminance(right)].sort((a, b) => b - a);
  return (high! + 0.05) / (low! + 0.05);
}

describe('trade page model helpers', () => {
  it('writes values with a true minus sign, and no sign on zero', () => {
    expect(formatSigned(50.9)).toBe('+50.9');
    expect(formatSigned(-57.64)).toBe('−57.6');
    expect(formatSigned(-0.01)).toBe('0.0');
    expect(formatPav(9.3417, 2)).toBe('9.34');
  });

  it('gives every club badge text that meets WCAG AA on its colour', () => {
    for (const club of CLUBS) {
      const style = clubStyle(club);
      expect(contrast(style.fill, style.ink), club).toBeGreaterThanOrEqual(4.5);
    }
    expect(inkOn('#ffffff')).toBe('#000000');
    expect(inkOn('#001f3d')).toBe('#ffffff');
  });

  it('shows a near-white guernsey by its trim, so the club reads as a colour', () => {
    expect(clubStyle('Geelong')).toMatchObject({ abbreviation: 'GEE', fill: '#001f3d' });
    expect(clubStyle('North Melbourne').fill).toBe('#1a3b8e');
  });

  it('draws a club square in both guernsey colours, a white guernsey leading with its trim', () => {
    expect(clubSquare('Geelong')).toEqual({ main: '#001f3d', second: '#ffffff' });
    expect(clubSquare('Sydney')).toEqual({ main: '#e1251b', second: '#ffffff' });
    expect(clubSquare('Essendon')).toEqual({ main: '#000000', second: '#cc2031' });
    expect(clubSquare('Richmond')).not.toEqual(clubSquare('Essendon'));
  });

  it('round-trips a trade id through its hash, and keeps pages on the private path', () => {
    expect(tradeHash('trade:2021-gee-wbd')).toBe('#trade=trade%3A2021-gee-wbd');
    expect(tradeIdFromHash('#trade=trade%3A2021-gee-wbd')).toBe('trade:2021-gee-wbd');
    expect(tradeIdFromHash('#trade=%E0%A4%A')).toBeNull();
    expect(tradeIdFromHash('#bid-pick-1')).toBeNull();
    expect(tradeStoryHref('trade:2021-gee-wbd')).toBe(
      '/dev/afl-trade-stories/trade%3A2021-gee-wbd'
    );
  });

  it('writes a pick label in lower case inside a sentence', () => {
    expect(inSentence('Pick 15 (WCE)')).toBe('pick 15 (WCE)');
    expect(inSentence('Pick 20 → pick 25')).toBe('pick 20 → pick 25');
    expect(inSentence('2021 4th round')).toBe('2021 4th round');
    expect(inSentence('Pickett')).toBe('Pickett');
  });

  it('writes lists and ladder positions as a footy fan reads them', () => {
    expect(nameList(['Melbourne'])).toBe('Melbourne');
    expect(nameList(['Melbourne', 'Sydney'])).toBe('Melbourne and Sydney');
    expect(nameList(['Melbourne', 'Port Adelaide', 'Sydney'])).toBe(
      'Melbourne, Port Adelaide and Sydney'
    );
    expect([1, 2, 3, 4, 8, 11, 12, 13, 15, 21, 22].map(ordinal)).toEqual([
      '1st',
      '2nd',
      '3rd',
      '4th',
      '8th',
      '11th',
      '12th',
      '13th',
      '15th',
      '21st',
      '22nd',
    ]);
  });

  it('names a leftover pick’s player beside the nominee on the last spent pick only', () => {
    // GWS 2026: pick 13 carries Jake Eime, the player its leftover points became; pick 8 does not.
    const bid = {
      match: {
        pricing: {
          status: 'shared',
          leftover: { spentNativePickId: 'order-13', remainderPoints: 1029.9 },
        },
        spentPicks: [{ nativePickId: 'order-8' }, { nativePickId: 'order-13' }],
      },
      leftoverPlayers: [{ name: 'Jake Eime', whole: true }],
    } as unknown as AflTradePageBidShare['bid'];
    expect(shareSubject('Ethan Matthews', { bid, spentIndex: 1 })).toBe(
      'Ethan Matthews, plus Jake Eime'
    );
    expect(shareSubject('Ethan Matthews', { bid, spentIndex: 0 })).toBe('Ethan Matthews');
    expect(shareSubject('Ethan Matthews', null)).toBe('Ethan Matthews');
  });

  it('wraps scarf callouts and marks cut text with an ellipsis', () => {
    expect(wrapText('Geelong get Jeremy Cameron and 2 more.', 19)).toEqual([
      'Geelong get Jeremy',
      'Cameron and 2 more.',
    ]);
    expect(clampLines(['one', 'two,', 'three'], 2)).toEqual(['one', 'two…']);
    expect(clampLines(['one'], 2)).toEqual(['one']);
  });

  it('says when a scarf callout leaves part of its step out', () => {
    const step = {
      key: 'trade:t',
      kind: 'trade' as const,
      year: 2020,
      label: '2020',
      title: 'GEE ⇄ GWS',
      named: 'Geelong and GWS trade',
      text: 'Geelong get Jeremy Cameron and 2 more.',
      full: 'Geelong get Jeremy Cameron, pick 13 and pick 17.',
      spoken: '',
    };
    // A shortened list is cut however wide the callout is.
    expect(calloutText(step, 34)).toEqual({
      lines: ['Geelong get Jeremy Cameron and 2', 'more.'],
      cut: true,
    });
    const whole = { ...step, text: step.full, full: null };
    expect(calloutText(whole, 34).cut).toBe(false);
    // Past four lines, the callout ends in an ellipsis and is cut too.
    expect(calloutText(whole, 10)).toEqual({
      lines: ['Geelong', 'get Jeremy', 'Cameron,', 'pick 13…'],
      cut: true,
    });
  });

  it('keeps a surname that has more than one word whole', () => {
    expect(surname('Jacob van Rooyen')).toBe('van Rooyen');
    expect(surname('Archie Van Dyk')).toBe('Van Dyk');
    expect(surname('Callum Ah Chee')).toBe('Ah Chee');
    expect(surname('Jeremy Cameron')).toBe('Cameron');
    expect(surname('Cameron')).toBe('Cameron');
    const player = {
      key: 'k',
      name: 'Jacob van Rooyen',
      clubName: 'Melbourne',
      value: 96.7,
      gotAway: false,
      arrivalYear: 2021,
    };
    expect(scarfPanelTitle(player)).toBe('VAN ROOYEN');
  });

  it('reads a trade’s clubs in words, not with the swap mark', () => {
    expect(clubList([{ clubName: 'Richmond' }, { clubName: 'Geelong' }])).toBe(
      'Richmond and Geelong'
    );
    expect(
      clubList(
        ['Western Bulldogs', 'Adelaide', 'Melbourne', 'St Kilda'].map((clubName) => ({ clubName }))
      )
    ).toBe('Western Bulldogs, Adelaide, Melbourne and St Kilda');
  });

  it('shows a board pick label with the site’s abbreviation and reads it with the club’s name', () => {
    expect(pickLabelText('R3 (GCS) - Pick 42')).toEqual({
      shown: 'R3 (GC) - Pick 42',
      spoken: 'Round 3 (Gold Coast), pick 42',
    });
    expect(pickLabelText('R2 (RCH) - Pick 38')).toEqual({
      shown: 'R2 (RIC) - Pick 38',
      spoken: 'Round 2 (Richmond), pick 38',
    });
    expect(pickLabelText('R2 (BRL)').spoken).toBe('Round 2 (Brisbane)');
    // GWS is the club's own name on the site, so only the round and pick change.
    expect(pickLabelText('R3 (GWS) - Pick 41')).toEqual({
      shown: 'R3 (GWS) - Pick 41',
      spoken: 'Round 3 (GWS), pick 41',
    });
    for (const code of ['ADE', 'NTH', 'PAD', 'WCE', 'STK', 'WBD'])
      expect(pickLabelText(`R1 (${code}) - Pick 1`).spoken).not.toContain(code);
    expect(pickLabelText('Pick 34')).toEqual({ shown: 'Pick 34', spoken: 'Pick 34' });
    expect(pickLabelText('R1 (XYZ) - Pick 9')).toEqual({
      shown: 'R1 (XYZ) - Pick 9',
      spoken: 'R1 (XYZ) - Pick 9',
    });
  });
});

describe('trade page type scale', () => {
  const directory = join(__dirname, '../../src/components/aflTradeStory');
  /** Text sizes outside the four (32, 24, 15 and 13px, set in rem), as file: class. */
  const offScale = readdirSync(directory)
    .filter((file) => file.endsWith('.tsx') && file !== 'ClubBadge.tsx')
    .flatMap((file) =>
      [
        ...readFileSync(join(directory, file), 'utf8').matchAll(
          /\btext-(?:xs|sm|base|lg|[2-9]?xl|\[[\d.]+(?:px|rem)\])/gu
        ),
      ].map(([match]) => `${file}: ${match}`)
    );

  it('uses only the four approved sizes (badges and SVG labels exempt)', () => {
    // The scarf sidebar's nets are 20px (1.25rem) by owner decision, 2026-10-18.
    expect(offScale).toEqual(['TradeScarf.tsx: text-[1.25rem]']);
    const css = readFileSync(join(directory, 'tradeStory.css'), 'utf8');
    expect(
      [...css.matchAll(/font-size: ([\d.]+)rem/gu)].map(([, size]) => Number(size) * 16)
    ).toEqual([15, 32, 24, 15, 13]);
  });
});
