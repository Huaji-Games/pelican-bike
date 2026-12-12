/**
 * Sound preferences, remembered per device.
 *
 * Deliberately tiny: two switches, both on by default. The music loop and the
 * effects live on separate buses, so a rider who wants to hear the jump cue but
 * not the soundtrack can have exactly that, and the choice survives a reload.
 */

import { writable } from 'svelte/store';
import { setMusicMuted } from './music.ts';
import { setBusLevel, SFX_LEVEL } from './synth.ts';

export interface AudioSettings {
  music: boolean;
  sfx: boolean;
}

const KEY = 'pelicant.audio';
const DEFAULTS: AudioSettings = { music: true, sfx: true };

export const audioSettings = writable<AudioSettings>({ ...DEFAULTS });

function load(): AudioSettings {
  if (typeof localStorage === 'undefined') return { ...DEFAULTS };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw) as Partial<AudioSettings>;
    return {
      music: typeof parsed.music === 'boolean' ? parsed.music : DEFAULTS.music,
      sfx: typeof parsed.sfx === 'boolean' ? parsed.sfx : DEFAULTS.sfx,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

function save(next: AudioSettings): AudioSettings {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // storage disabled — the choice just does not persist
    }
  }
  return next;
}

function apply(next: AudioSettings): void {
  setMusicMuted(!next.music);
  setBusLevel('sfx', next.sfx ? SFX_LEVEL : 0, 0.08);
}

/** Apply a change to the audio graph and remember it. */
function commit(next: AudioSettings): AudioSettings {
  apply(next);
  return save(next);
}

let hydrated = false;

export function hydrateAudioSettings(): void {
  if (hydrated) return;
  hydrated = true;
  const next = load();
  audioSettings.set(next);
  apply(next);
}

export function toggleMusic(): void {
  audioSettings.update((current) => commit({ ...current, music: !current.music }));
}

export function toggleSfx(): void {
  audioSettings.update((current) => commit({ ...current, sfx: !current.sfx }));
}

/** Silences everything at once, for the in-match button. */
export function toggleSound(): void {
  audioSettings.update((current) => {
    const on = !(current.music || current.sfx);
    return commit({ music: on, sfx: on });
  });
}
