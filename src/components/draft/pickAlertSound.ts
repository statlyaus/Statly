import type { PickAlert } from './useLivePickClock';

/** One blast of a footy siren: three detuned horns behind a filter that takes the harsh top off. */
function soundSiren(context: AudioContext, start: number, seconds: number): void {
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 1500;

  const volume = context.createGain();
  volume.gain.setValueAtTime(0.0001, start);
  volume.gain.exponentialRampToValueAtTime(0.13, start + 0.05);
  volume.gain.setValueAtTime(0.13, start + seconds - 0.12);
  volume.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  filter.connect(volume).connect(context.destination);

  for (const pitch of [392, 395, 494]) {
    const horn = context.createOscillator();
    horn.type = 'sawtooth';
    horn.frequency.setValueAtTime(pitch * 0.93, start);
    horn.frequency.exponentialRampToValueAtTime(pitch, start + 0.08);
    horn.connect(filter);
    horn.start(start);
    horn.stop(start + seconds);
  }
}

/** One long siren when it is your pick, two short ones at ten seconds left. */
export function playPickAlertSound(alert: PickAlert): void {
  try {
    const context = new AudioContext();
    const start = context.currentTime + 0.03;
    if (alert === 'your-turn') {
      soundSiren(context, start, 1);
    } else {
      soundSiren(context, start, 0.28);
      soundSiren(context, start + 0.38, 0.28);
    }
    window.setTimeout(() => void context.close(), 1500);
  } catch {
    // Ignore autoplay restrictions or environments without Web Audio.
  }
}
