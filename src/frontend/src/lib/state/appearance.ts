import { writable } from 'svelte/store';

/**
 * Outfit picker data. Two independent tracks — the pelican and the bike — with
 * placeholder palettes for now; the real art lands later.
 */
export interface Outfit {
  id: string;
  name: string;
  body: string;
  accent: string;
  note: string;
}

export const PELICAN_OUTFITS: Outfit[] = [
  { id: 'snow', name: '雪鹈鹕', body: '#f8fafc', accent: '#fbbf24', note: '默认涂装' },
  { id: 'sunset', name: '落日', body: '#fca5a5', accent: '#f59e0b', note: '暖色羽毛' },
  { id: 'night', name: '夜行', body: '#1e293b', accent: '#38bdf8', note: '深色剪影' },
  { id: 'mint', name: '薄荷', body: '#a7f3d0', accent: '#0f766e', note: '清爽配色' },
  { id: 'coral', name: '珊瑚', body: '#fda4af', accent: '#be123c', note: '海滩风' },
  { id: 'ink', name: '墨羽', body: '#64748b', accent: '#f8fafc', note: '灰调羽毛' },
];

export const BIKE_OUTFITS: Outfit[] = [
  { id: 'sky', name: '晴空', body: '#0284c7', accent: '#e2e8f0', note: '默认涂装' },
  { id: 'ink', name: '墨黑', body: '#0f1e36', accent: '#94a3b8', note: '低调素车' },
  { id: 'leaf', name: '苔绿', body: '#558b2f', accent: '#d9f99d', note: '林道配色' },
  { id: 'sand', name: '沙丘', body: '#d97706', accent: '#fef3c7', note: '沙滩风' },
  { id: 'rose', name: '玫红', body: '#be123c', accent: '#fecdd3', note: '高调涂装' },
  { id: 'ice', name: '冰蓝', body: '#7dd3fc', accent: '#0c4a6e', note: '冷色涂装' },
];

export interface Appearance {
  pelican: string;
  bike: string;
}

const KEY = 'pelicant.appearance';
const DEFAULT: Appearance = { pelican: 'snow', bike: 'sky' };

function load(): Appearance {
  if (typeof localStorage === 'undefined') return { ...DEFAULT };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT };
    const parsed = JSON.parse(raw) as Partial<Appearance>;
    return {
      pelican: PELICAN_OUTFITS.some((o) => o.id === parsed.pelican) ? parsed.pelican! : DEFAULT.pelican,
      bike: BIKE_OUTFITS.some((o) => o.id === parsed.bike) ? parsed.bike! : DEFAULT.bike,
    };
  } catch {
    return { ...DEFAULT };
  }
}

export const appearance = writable<Appearance>({ ...DEFAULT });

let hydrated = false;

export function hydrateAppearance(): void {
  if (hydrated) return;
  hydrated = true;
  appearance.set(load());
}

export function setPelicanOutfit(id: string): void {
  appearance.update((current) => save({ ...current, pelican: id }));
}

export function setBikeOutfit(id: string): void {
  appearance.update((current) => save({ ...current, bike: id }));
}

export function findPelican(id: string): Outfit {
  return PELICAN_OUTFITS.find((o) => o.id === id) ?? PELICAN_OUTFITS[0];
}

export function findBike(id: string): Outfit {
  return BIKE_OUTFITS.find((o) => o.id === id) ?? BIKE_OUTFITS[0];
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
