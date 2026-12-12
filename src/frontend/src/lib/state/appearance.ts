import { writable } from 'svelte/store';
import {
  BIKE_OUTFITS,
  DEFAULT_OUTFIT,
  PELICAN_OUTFITS,
  findBikeOutfit,
  findPelicanOutfit,
  normalizeOutfit,
  type Outfit,
  type PlayerOutfit,
} from '@pelicant/shared';

/**
 * The outfit picker's local state.
 *
 * The catalog itself lives in shared, because the server has to validate the
 * same ids; this module only remembers what the player picked on this device so
 * the next room starts with it. The room is the source of truth for what
 * everyone is actually wearing — see `pushOutfit` in `state/game.ts`.
 */
export { BIKE_OUTFITS, PELICAN_OUTFITS, findBikeOutfit, findPelicanOutfit };
export type { Outfit };

export type Appearance = PlayerOutfit;

const KEY = 'pelicant.appearance';

function load(): Appearance {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_OUTFIT };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_OUTFIT };
    return normalizeOutfit(JSON.parse(raw) as Partial<Appearance>);
  } catch {
    return { ...DEFAULT_OUTFIT };
  }
}

export const appearance = writable<Appearance>({ ...DEFAULT_OUTFIT });

let hydrated = false;

export function hydrateAppearance(): void {
  if (hydrated) return;
  hydrated = true;
  appearance.set(load());
}

/** Adopt a partial pick locally and remember it for the next visit. */
export function chooseAppearance(patch: Partial<Appearance>): void {
  appearance.update((current) => save(normalizeOutfit({ ...current, ...patch })));
}

export function setPelicanOutfit(id: string): void {
  chooseAppearance({ pelican: id });
}

export function setBikeOutfit(id: string): void {
  chooseAppearance({ bike: id });
}

export function findPelican(id: string): Outfit {
  return findPelicanOutfit(id);
}

export function findBike(id: string): Outfit {
  return findBikeOutfit(id);
}

function save(next: Appearance): Appearance {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // storage disabled — the choice just does not persist
    }
  }
  return next;
}
