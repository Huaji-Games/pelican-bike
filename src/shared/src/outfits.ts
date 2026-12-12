import type { Role } from './types';

/**
 * Cosmetic palettes — 涂装 — for the pelican and the bike.
 *
 * The catalog lives in shared on purpose: the server validates every pick and
 * every client paints with the same ids, so both ends have to agree on what a
 * legal outfit is. Adding an entry here is all it takes for the outfit to show
 * up in the lobby picker and to be paintable in game.
 */
export interface OutfitDetail {
  /** 喙的三层颜色；不给就用 accent 混出原版橙喙 */
  beak?: string;
  beakLight?: string;
  beakDeep?: string;
  /** 翅膀和尾羽内层 */
  wing?: string;
  /** 腿 */
  leg?: string;
  /** 同心圆眼睛：虹膜 + 瞳孔；给了 iris 才画成圆环眼 */
  iris?: string;
  pupil?: string;
}

export interface Outfit {
  id: string;
  name: string;
  /** Main fill: feathers for the pelican, the frame for the bike. */
  body: string;
  /** Second colour: beak, flippers, hubs, trim. */
  accent: string;
  note: string;
  /** Optional per-part overrides; only the pelican currently uses them. */
  detail?: OutfitDetail;
}

export const PELICAN_OUTFITS: readonly Outfit[] = [
  { id: 'snow', name: '雪鹈鹕', body: '#f8fafc', accent: '#fbbf24', note: '默认涂装' },
  {
    id: 'custard',
    name: '奶鹕',
    body: '#ffd93b',
    accent: '#f97316',
    note: '奶黄羽衣 · 橙喙绿眼',
    detail: {
      beak: '#f97316',
      beakLight: '#fb923c',
      beakDeep: '#b45309',
      wing: '#ffe89a',
      leg: '#f97316',
      iris: '#22c55e',
      pupil: '#0b1526',
    },
  },
  { id: 'sunset', name: '落日', body: '#fca5a5', accent: '#f59e0b', note: '暖色羽毛' },
  { id: 'night', name: '夜行', body: '#1e293b', accent: '#38bdf8', note: '深色剪影' },
  { id: 'mint', name: '薄荷', body: '#a7f3d0', accent: '#0f766e', note: '清爽配色' },
  { id: 'coral', name: '珊瑚', body: '#fda4af', accent: '#be123c', note: '海滩风' },
  { id: 'ink', name: '墨羽', body: '#64748b', accent: '#f8fafc', note: '灰调羽毛' },
];

export const BIKE_OUTFITS: readonly Outfit[] = [
  { id: 'sky', name: '晴空', body: '#0284c7', accent: '#e2e8f0', note: '默认涂装' },
  { id: 'ink', name: '墨黑', body: '#0f1e36', accent: '#94a3b8', note: '低调素车' },
  { id: 'leaf', name: '苔绿', body: '#558b2f', accent: '#d9f99d', note: '林道配色' },
  { id: 'sand', name: '沙丘', body: '#d97706', accent: '#fef3c7', note: '沙滩风' },
  { id: 'rose', name: '玫红', body: '#be123c', accent: '#fecdd3', note: '高调涂装' },
  { id: 'ice', name: '冰蓝', body: '#7dd3fc', accent: '#0c4a6e', note: '冷色涂装' },
];

/** One player's two independent picks. */
export interface PlayerOutfit {
  pelican: string;
  bike: string;
}

/**
 * The outfit worn by each co-op role.
 *
 * Cosmetics are per-viewer, not per-seat: every player picks one whole set
 * (pelican + bike) on the home page and sees their own rig painted with it. The
 * room still carries all three so the lobby can show who is wearing what, even
 * though the race itself only ever paints the local player's pick.
 */
export type RoleOutfits = Record<Role, PlayerOutfit>;

export const DEFAULT_PELICAN_OUTFIT = 'snow';
export const DEFAULT_BIKE_OUTFIT = 'sky';

export const DEFAULT_OUTFIT: PlayerOutfit = {
  pelican: DEFAULT_PELICAN_OUTFIT,
  bike: DEFAULT_BIKE_OUTFIT,
};

export function isPelicanOutfit(id: unknown): id is string {
  return typeof id === 'string' && PELICAN_OUTFITS.some((o) => o.id === id);
}

export function isBikeOutfit(id: unknown): id is string {
  return typeof id === 'string' && BIKE_OUTFITS.some((o) => o.id === id);
}

export function findPelicanOutfit(id: string | null | undefined): Outfit {
  return PELICAN_OUTFITS.find((o) => o.id === id) ?? PELICAN_OUTFITS[0]!;
}

export function findBikeOutfit(id: string | null | undefined): Outfit {
  return BIKE_OUTFITS.find((o) => o.id === id) ?? BIKE_OUTFITS[0]!;
}

/** Fill unknown or missing ids in with the defaults. Never throws. */
export function normalizeOutfit(raw: Partial<PlayerOutfit> | null | undefined): PlayerOutfit {
  const pelican = raw?.pelican;
  const bike = raw?.bike;
  return {
    pelican: isPelicanOutfit(pelican) ? pelican : DEFAULT_PELICAN_OUTFIT,
    bike: isBikeOutfit(bike) ? bike : DEFAULT_BIKE_OUTFIT,
  };
}

export function sameOutfit(a: PlayerOutfit, b: PlayerOutfit): boolean {
  return a.pelican === b.pelican && a.bike === b.bike;
}

/** Stable identity for an outfit set, used as a texture-key suffix. */
export function outfitKey(outfit: PlayerOutfit | null | undefined): string {
  const set = normalizeOutfit(outfit);
  return `${set.pelican}.${set.bike}`;
}

export function defaultRoleOutfits(): RoleOutfits {
  return {
    feet: { ...DEFAULT_OUTFIT },
    body: { ...DEFAULT_OUTFIT },
    beak: { ...DEFAULT_OUTFIT },
  };
}

/** Collapse the seated players into the per-role map the lobby previews. */
export function roleOutfitsOf(
  entries: Iterable<{ role: Role | ''; outfit: PlayerOutfit }>,
): RoleOutfits {
  const outfits = defaultRoleOutfits();
  for (const entry of entries) {
    if (!entry.role) continue;
    outfits[entry.role] = normalizeOutfit(entry.outfit);
  }
  return outfits;
}
