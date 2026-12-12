/**
 * The looping background score.
 *
 * Same idea as the effects: no files, just a step sequencer scheduling notes a
 * little ahead of the audio clock so timing does not depend on frame rate. Two
 * short loops cover the game - a relaxed one for the menus and lobby, a faster
 * one once the match starts - and both are written in the same pentatonic key so
 * they can cut into each other without clashing.
 */

import { audioNow, ensureAudio, hasAudio, MUSIC_LEVEL, noise, setBusLevel, tone } from './synth.ts';

export type TrackName = 'menu' | 'race';

const A4 = 440;

function hz(semitones: number): number {
  return A4 * 2 ** (semitones / 12);
}

interface TrackDef {
  bpm: number;
  /** One entry per eighth note; null is a rest. Semitones from A4. */
  bass: (number | null)[];
  lead: (number | null)[];
  leadType: OscillatorType;
  leadGain: number;
  /** Eighth-note indices that get a shaker hit. */
  shaker: number[];
  /** Eighth-note indices that get a soft kick. */
  kick: number[];
}

const STEPS = 16;
const LOOKAHEAD = 0.2;

const TRACKS: Record<TrackName, TrackDef> = {
  // A minor pentatonic bounce: bass walks A-C-D-E-G, lead answers it.
  menu: {
    bpm: 124,
    bass: [-24, null, null, -24, -21, null, -19, null, -17, null, null, -17, -14, null, -19, -24],
    lead: [3, null, 5, 7, null, 10, 7, null, 5, null, 3, null, 2, 3, null, 0],
    leadType: 'triangle',
    leadGain: 0.13,
    shaker: [2, 6, 10, 14],
    kick: [0, 8],
  },

  // The same key at race pace: a driving eighth-note bass and a sparse stab.
  race: {
    bpm: 148,
    bass: [
      -24, -24, -24, -24, -17, -17, -17, -17, -19, -19, -19, -19, -22, -22, -22, -22,
    ],
    lead: [null, null, 12, null, null, null, 10, null, 7, null, 5, null, null, 7, null, 3],
    leadType: 'square',
    leadGain: 0.1,
    shaker: [1, 3, 5, 7, 9, 11, 13, 15],
    kick: [0, 4, 8, 12],
  },
};

let timer: ReturnType<typeof setInterval> | null = null;
let track: TrackName | null = null;
/** The loop the app wants, which may be remembered before audio is unlocked. */
let wanted: TrackName | null = null;
let step = 0;
let nextTime = 0;
let muted = false;

function emitStep(def: TrackDef, at: number, stepDuration: number, index: number): void {
  const bass = def.bass[index] ?? null;
  if (bass !== null) {
    tone({
      at,
      freq: hz(bass),
      dur: stepDuration * 1.7,
      type: 'triangle',
      gain: 0.2,
      bus: 'music',
      filter: { type: 'lowpass', freq: 620, q: 0.9 },
    });
  }

  const lead = def.lead[index] ?? null;
  if (lead !== null) {
    tone({
      at,
      freq: hz(lead),
      dur: stepDuration * 0.85,
      type: def.leadType,
      gain: def.leadGain,
      bus: 'music',
    });
  }

  if (def.shaker.includes(index)) {
    noise({
      at,
      dur: 0.055,
      gain: 0.05,
      bus: 'music',
      filter: { type: 'highpass', freq: 6200, q: 0.7 },
    });
  }

  if (def.kick.includes(index)) {
    tone({ at, freq: hz(-29), dur: 0.13, type: 'sine', gain: 0.17, glideTo: hz(-41), bus: 'music' });
  }
}

function pump(): void {
  const def = track ? TRACKS[track] : null;
  if (!def) return;
  const now = audioNow();
  if (now === 0) return;

  // A hidden tab freezes timers; re-anchor instead of scheduling a burst of
  // catch-up notes the moment it comes back.
  if (now - nextTime > 1) nextTime = now + 0.05;

  const stepDuration = 60 / def.bpm / 2;
  while (nextTime < now + LOOKAHEAD) {
    if (!muted) emitStep(def, nextTime, stepDuration, step);
    nextTime += stepDuration;
    step = (step + 1) % STEPS;
  }
}

/**
 * Ask for a loop. Nothing is scheduled until the browser has been unlocked by a
 * gesture (`resumeMusic`), which is why this never builds a context itself -
 * iOS happily creates one outside a gesture and then refuses to play it.
 */
export function startMusic(name: TrackName): void {
  wanted = name;
  if (hasAudio()) begin(name);
}

/** Called from the first real gesture; starts whatever loop was requested. */
export function resumeMusic(): void {
  if (wanted) begin(wanted);
}

function begin(name: TrackName): void {
  const context = ensureAudio();
  if (!context) return;
  if (track === name && timer !== null) {
    setBusLevel('music', muted ? 0 : MUSIC_LEVEL, 0.5);
    return;
  }

  track = name;
  step = 0;
  nextTime = context.currentTime + 0.1;
  if (timer === null) timer = setInterval(pump, 40);
  setBusLevel('music', muted ? 0 : MUSIC_LEVEL, 0.8);
  pump();
}

export function stopMusic(): void {
  if (timer !== null) {
    clearInterval(timer);
    timer = null;
  }
  track = null;
  setBusLevel('music', 0, 0.2);
}

export function setMusicMuted(value: boolean): void {
  muted = value;
  setBusLevel('music', value ? 0 : MUSIC_LEVEL, 0.25);
}

export function isMusicPlaying(): boolean {
  return timer !== null && !muted;
}
