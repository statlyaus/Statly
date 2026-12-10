import { describe, expect, it } from 'vitest';

import { FALLBACK_GUERNSEY, guernseyBackground, guernseyFor } from './clubGuernseys';

describe('guernseyFor', () => {
  it('gives each club its colours and pattern', () => {
    expect(guernseyFor('Collingwood')).toMatchObject({ pattern: 'stripes', base: '#000000' });
    expect(guernseyFor('Richmond')).toMatchObject({ pattern: 'sash', trim: '#fed102' });
    expect(guernseyFor('Geelong').pattern).toBe('hoops');
  });

  it('understands club aliases', () => {
    expect(guernseyFor('Adelaide Crows')).toEqual(guernseyFor('Adelaide'));
    expect(guernseyFor('GWS Giants')).toEqual(guernseyFor('GWS'));
  });

  it('falls back to a neutral jumper', () => {
    expect(guernseyFor(null)).toBe(FALLBACK_GUERNSEY);
    expect(guernseyFor('  ')).toBe(FALLBACK_GUERNSEY);
    expect(guernseyFor('Tasmania Devils')).toBe(FALLBACK_GUERNSEY);
  });
});

describe('guernseyBackground', () => {
  it('paints a plain jumper in its base colour', () => {
    expect(guernseyBackground('Carlton')).toBe('#0e1e2d');
  });

  it('draws the pattern in the club colours', () => {
    const stKilda = guernseyBackground('St Kilda');
    expect(stKilda).toContain('90deg');
    expect(stKilda).toContain('#ed0f05');
    expect(stKilda).toContain('#ffffff');
    expect(guernseyBackground('Collingwood')).toMatch(/^repeating-linear-gradient\(90deg/);
    expect(guernseyBackground('Geelong')).toMatch(/^repeating-linear-gradient\(180deg/);
  });

  it('lies the jumper down for a horizontal bar', () => {
    expect(guernseyBackground('Geelong', 'across')).toMatch(/^repeating-linear-gradient\(90deg/);
    expect(guernseyBackground('Collingwood', 'across')).toMatch(
      /^repeating-linear-gradient\(180deg/
    );
  });

  it('points the vee at the neck', () => {
    expect(guernseyBackground('Port Adelaide')).toMatch(/^conic-gradient\(from -60deg at 50% 30px/);
    expect(guernseyBackground('Port Adelaide', 'across')).toMatch(
      /^conic-gradient\(from 210deg at 30px 50%/
    );
  });

  it('gives every club a background', () => {
    for (const club of [
      'Adelaide',
      'Brisbane',
      'Essendon',
      'Fremantle',
      'Melbourne',
      'Port Adelaide',
      'Western Bulldogs',
    ]) {
      expect(guernseyBackground(club)).toContain(guernseyFor(club).base);
    }
  });
});
