/**
 * The only WebAudio context in the app.
 *
 * The music bus may carry a recorded track, but every sound effect (and the
 * menu loop) is generated here in code rather than shipped as a file, so there
 * is no asset pipeline to maintain for a handful of blips. Two buses hang off
 * the master gain - one for music, one for effects - so the two can be muted
 * independently.
 *
 * Nothing is created until the browser has seen a real gesture: an AudioContext
 * built before that starts suspended and stays silent no matter how many notes
 * are scheduled into it. `unlock()` is what turns the graph on, and the app
 * calls it from the first pointer or key event.
 */

export type BusName = 'music' | 'sfx';

type AudioCtor = typeof AudioContext;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let musicBus: GainNode | null = null;
let sfxBus: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;

const MASTER_LEVEL = 0.9;
export const MUSIC_LEVEL = 0.26;
export const SFX_LEVEL = 0.42;

/**
 * Levels the app wants, remembered even before a context exists. Muting from a
 * settings page that loads before the first gesture must still stick.
 */
const desired: Record<BusName, number> = { music: 0, sfx: SFX_LEVEL };

function audioCtor(): AudioCtor | null {
  if (typeof window === 'undefined') return null;
  const withWebkit = window as Window & { webkitAudioContext?: AudioCtor };
  return window.AudioContext ?? withWebkit.webkitAudioContext ?? null;
}

/** Build the graph if it is missing, and wake it if the tab slept. */
export function ensureAudio(): AudioContext | null {
  const Ctor = audioCtor();
  if (!Ctor) return null;
  if (!ctx) {
    try {
      ctx = new Ctor();
    } catch {
      return null;
    }
    master = ctx.createGain();
    master.gain.value = MASTER_LEVEL;
    master.connect(ctx.destination);

    musicBus = ctx.createGain();
    musicBus.gain.value = desired.music;
    musicBus.connect(master);

    sfxBus = ctx.createGain();
    sfxBus.gain.value = desired.sfx;
    sfxBus.connect(master);
  }
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {
      // A browser that refuses to resume stays silent; nothing to recover from.
    });
  }
  return ctx;
}

/** Wake the graph from a user gesture. Safe to call as often as you like. */
export function unlock(): void {
  ensureAudio();
}

export function audioBus(name: BusName): GainNode | null {
  ensureAudio();
  return name === 'music' ? musicBus : sfxBus;
}

/** True once a context has actually been built (i.e. after a gesture). */
export function hasAudio(): boolean {
  return ctx !== null;
}

/** Current position on the audio clock, or 0 before the graph exists. */
export function audioNow(): number {
  return ctx?.currentTime ?? 0;
}

/**
 * Target level of a bus, ramped so mutes never click. Safe to call before any
 * audio exists: the level is remembered and applied when the graph is built.
 */
export function setBusLevel(name: BusName, level: number, fade = 0.12): void {
  desired[name] = Math.max(0, level);
  const c = ctx;
  const node = name === 'music' ? musicBus : sfxBus;
  if (!c || !node) return;
  const t = c.currentTime;
  node.gain.cancelScheduledValues(t);
  node.gain.setValueAtTime(node.gain.value, t);
  node.gain.linearRampToValueAtTime(desired[name], t + fade);
}

export interface ToneOptions {
  /** When to start, on the AudioContext clock. */
  at: number;
  /** Frequency in hertz. */
  freq: number;
  /** Note length in seconds (including the release tail). */
  dur: number;
  type?: OscillatorType;
  /** Peak gain before the bus level, 0..1. */
  gain?: number;
  /** Glide to this frequency by the end of the note. */
  glideTo?: number;
  bus?: BusName;
  /** Optional filter sweep, mostly to keep square-wave noise from hissing. */
  filter?: { type: BiquadFilterType; freq: number; to?: number; q?: number };
}

/** One oscillator note - the basic building block of every sound here. */
export function tone(options: ToneOptions): void {
  const c = ensureAudio();
  const out = audioBus(options.bus ?? 'sfx');
  if (!c || !out) return;

  const { at, freq, dur } = options;
  if (dur <= 0) return;

  const osc = c.createOscillator();
  osc.type = options.type ?? 'square';
  osc.frequency.setValueAtTime(freq, at);
  if (options.glideTo !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, options.glideTo), at + dur);
  }

  const env = c.createGain();
  const peak = Math.max(0.0001, options.gain ?? 0.2);
  // Short attack, exponential tail: percussive enough to read as a "blip".
  env.gain.setValueAtTime(0.0001, at);
  env.gain.linearRampToValueAtTime(peak, at + Math.min(0.02, dur * 0.25));
  env.gain.exponentialRampToValueAtTime(0.0001, at + dur);

  let tail: AudioNode = env;
  if (options.filter) {
    const filter = c.createBiquadFilter();
    filter.type = options.filter.type;
    filter.frequency.setValueAtTime(options.filter.freq, at);
    if (options.filter.to !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(60, options.filter.to), at + dur);
    }
    filter.Q.value = options.filter.q ?? 0.8;
    env.connect(filter);
    tail = filter;
  }

  osc.connect(env);
  tail.connect(out);
  osc.start(at);
  osc.stop(at + dur + 0.03);
  osc.onended = () => {
    osc.disconnect();
    env.disconnect();
    if (tail !== env) tail.disconnect();
  };
}

export interface NoiseOptions {
  at: number;
  dur: number;
  gain?: number;
  bus?: BusName;
  /** Shape of the noise burst. `lowpass` reads as a thud, `highpass` as a hit. */
  filter?: { type: BiquadFilterType; freq: number; to?: number; q?: number };
}

function noiseSource(): AudioBuffer | null {
  const c = ensureAudio();
  if (!c) return null;
  if (!noiseBuffer) {
    const frames = Math.floor(c.sampleRate * 0.5);
    noiseBuffer = c.createBuffer(1, frames, c.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1;
  }
  return noiseBuffer;
}

/** A filtered burst of white noise: crashes, landings, the shaker. */
export function noise(options: NoiseOptions): void {
  const c = ensureAudio();
  const out = audioBus(options.bus ?? 'sfx');
  const buffer = noiseSource();
  if (!c || !out || !buffer) return;

  const { at, dur } = options;
  if (dur <= 0) return;

  const source = c.createBufferSource();
  source.buffer = buffer;
  source.loop = true;

  const env = c.createGain();
  const peak = Math.max(0.0001, options.gain ?? 0.2);
  env.gain.setValueAtTime(peak, at);
  env.gain.exponentialRampToValueAtTime(0.0001, at + dur);

  const filter = c.createBiquadFilter();
  filter.type = options.filter?.type ?? 'lowpass';
  filter.frequency.setValueAtTime(options.filter?.freq ?? 1200, at);
  if (options.filter?.to !== undefined) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, options.filter.to), at + dur);
  }
  filter.Q.value = options.filter?.q ?? 0.7;

  source.connect(env);
  env.connect(filter);
  filter.connect(out);
  source.start(at);
  source.stop(at + dur + 0.02);
  source.onended = () => {
    source.disconnect();
    env.disconnect();
    filter.disconnect();
  };
}

/** A run of notes, evenly spaced - the shape of every jingle here. */
export function arpeggio(
  at: number,
  notes: { freq: number; dur: number }[],
  options: { gap: number; type?: OscillatorType; gain?: number; bus?: BusName },
): void {
  let time = at;
  for (const note of notes) {
    tone({
      at: time,
      freq: note.freq,
      dur: note.dur,
      type: options.type ?? 'square',
      gain: options.gain ?? 0.16,
      bus: options.bus ?? 'sfx',
    });
    time += options.gap;
  }
}
