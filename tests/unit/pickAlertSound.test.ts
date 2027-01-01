import { afterEach, expect, it, vi } from 'vitest';

import { playPickAlertSound } from '@/components/draft/pickAlertSound';

const blasts: Array<{ start: number; stop: number }> = [];

class FakeAudioContext {
  currentTime = 0;
  destination = {};
  private node() {
    const param = { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn(), value: 0 };
    return { gain: param, frequency: param, connect: (next: unknown) => next };
  }
  createBiquadFilter = () => this.node();
  createGain = () => this.node();
  createOscillator = () => {
    let started = 0;
    return {
      ...this.node(),
      start: (at: number) => void (started = at),
      stop: (at: number) => void blasts.push({ start: started, stop: at }),
    };
  };
  close = vi.fn();
}

afterEach(() => {
  blasts.length = 0;
  vi.unstubAllGlobals();
});

it('sounds one long siren for your pick and two short ones at ten seconds', () => {
  vi.stubGlobal('AudioContext', FakeAudioContext);

  playPickAlertSound('your-turn');
  expect(new Set(blasts.map((blast) => blast.start)).size).toBe(1);
  expect(blasts[0]!.stop - blasts[0]!.start).toBeCloseTo(1);

  blasts.length = 0;
  playPickAlertSound('ten-seconds');
  expect(new Set(blasts.map((blast) => blast.start)).size).toBe(2);
  expect(blasts[0]!.stop - blasts[0]!.start).toBeLessThan(0.5);
});

it('stays quiet where the browser has no Web Audio', () => {
  vi.stubGlobal('AudioContext', undefined);
  expect(() => playPickAlertSound('your-turn')).not.toThrow();
});
