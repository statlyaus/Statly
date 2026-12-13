import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Callout } from '@/components/aflTradeStory/ScarfParts';
import type { ScarfStep } from '@/components/aflTradeStory/scarfTimeline';

/**
 * The scarf timeline's callouts: a major event is set apart from a milestone by the shape of its pin
 * and the weight of its box, so colour is never the only cue (Apple HIG, Charting data).
 */

const step = (kind: ScarfStep['kind']): ScarfStep => ({
  key: `event:${kind}`,
  kind,
  year: 2021,
  label: '2021-03-18',
  title: 'Debut',
  named: 'Debut',
  text: '',
  full: null,
  spoken: '',
});

const drawn = (kind: ScarfStep['kind']) =>
  render(
    <svg>
      <Callout step={step(kind)} x={200} above lines={[]} />
    </svg>
  ).container;

describe('scarf callouts', () => {
  it('pins a major event with a diamond and a milestone with a ring', () => {
    expect(drawn('major').querySelector('[data-pin="major"]')).not.toBeNull();
    expect(drawn('milestone').querySelector('[data-pin="major"]')).toBeNull();
  });

  it('draws a major event box heavier than a milestone box', () => {
    const width = (kind: ScarfStep['kind']) =>
      Number(drawn(kind).querySelector('rect:not([data-pin])')!.getAttribute('stroke-width'));
    expect(width('major')).toBeGreaterThan(width('milestone'));
  });
});
