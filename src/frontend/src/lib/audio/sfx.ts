/**
 * Every sound effect in the game, synthesised from the small toolkit in
 * `synth.ts`.
 *
 * Each recipe is a handful of notes rather than a sample, which keeps them
 * consistent in loudness and instant to start - a rider hears the jump on the
 * same frame they press the button.
 */

import { arpeggio, ensureAudio, noise, tone } from './synth.ts';

export type SfxName =
  | 'click'
  | 'countdown'
  | 'go'
  | 'jump'
  | 'land'
  | 'crash'
  | 'tide'
  | 'thorns'
  | 'bomb'
  | 'win'
  | 'lose'
  | 'ready';

/** Semitones above A4 (440 Hz), the tuning everything here is written in. */
const A4 = 440;

function hz(semitones: number): number {
  return A4 * 2 ** (semitones / 12);
}

export function playSfx(name: SfxName): void {
  const context = ensureAudio();
  if (!context) return;
  const at = context.currentTime + 0.005;

  switch (name) {
    case 'click':
      tone({ at, freq: hz(7), dur: 0.05, type: 'triangle', gain: 0.1, glideTo: hz(3) });
      break;

    case 'ready':
      tone({ at, freq: hz(7), dur: 0.09, type: 'triangle', gain: 0.13 });
      tone({ at: at + 0.09, freq: hz(12), dur: 0.12, type: 'triangle', gain: 0.13 });
      break;

    case 'countdown':
      tone({ at, freq: hz(-5), dur: 0.12, type: 'square', gain: 0.12, filter: { type: 'lowpass', freq: 1800 } });
      break;

    case 'go':
      arpeggio(
        at,
        [
          { freq: hz(3), dur: 0.1 },
          { freq: hz(7), dur: 0.1 },
          { freq: hz(12), dur: 0.22 },
        ],
        { gap: 0.08, type: 'square', gain: 0.14 },
      );
      break;

    case 'jump':
      // Beak push: a short rising sweep, felt more than heard.
      tone({
        at,
        freq: hz(-12),
        dur: 0.16,
        type: 'sawtooth',
        gain: 0.1,
        glideTo: hz(7),
        filter: { type: 'lowpass', freq: 900, to: 3200, q: 6 },
      });
      break;

    case 'land':
      tone({ at, freq: hz(-24), dur: 0.1, type: 'sine', gain: 0.16, glideTo: hz(-31) });
      noise({ at, dur: 0.12, gain: 0.16, filter: { type: 'lowpass', freq: 700, to: 200 } });
      break;

    case 'crash':
      // Tumbling wheels, then the frame hitting the ground.
      noise({ at, dur: 0.32, gain: 0.3, filter: { type: 'lowpass', freq: 2400, to: 160, q: 1.2 } });
      tone({ at, freq: hz(-7), dur: 0.34, type: 'square', gain: 0.12, glideTo: hz(-26) });
      break;

    case 'tide':
      // Water coming in: filtered noise pulling up, no pitch.
      noise({ at, dur: 0.3, gain: 0.22, filter: { type: 'highpass', freq: 300, to: 1600, q: 2 } });
      break;

    case 'thorns':
      noise({ at, dur: 0.18, gain: 0.24, filter: { type: 'highpass', freq: 2400, to: 900, q: 3 } });
      tone({ at, freq: hz(-2), dur: 0.14, type: 'sawtooth', gain: 0.08, glideTo: hz(-14) });
      break;

    case 'bomb':
      tone({ at, freq: hz(-14), dur: 0.4, type: 'triangle', gain: 0.26, glideTo: hz(-38) });
      noise({ at, dur: 0.45, gain: 0.3, filter: { type: 'lowpass', freq: 1600, to: 90, q: 1 } });
      break;

    case 'win':
      // Same little fanfare the result card shows, in sound.
      arpeggio(
        at,
        [
          { freq: hz(3), dur: 0.14 },
          { freq: hz(7), dur: 0.14 },
          { freq: hz(10), dur: 0.14 },
          { freq: hz(15), dur: 0.14 },
          { freq: hz(19), dur: 0.42 },
        ],
        { gap: 0.11, type: 'square', gain: 0.13 },
      );
      tone({ at, freq: hz(-21), dur: 0.5, type: 'triangle', gain: 0.12 });
      break;

    case 'lose':
      arpeggio(
        at,
        [
          { freq: hz(3), dur: 0.18 },
          { freq: hz(0), dur: 0.18 },
          { freq: hz(-4), dur: 0.18 },
          { freq: hz(-9), dur: 0.5 },
        ],
        { gap: 0.14, type: 'triangle', gain: 0.14 },
      );
      break;
  }
}
