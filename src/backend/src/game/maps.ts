import type { GameMap } from '@pelicant/shared';
import mountain01 from '../../maps/mountain-01.json';

const maps: Record<string, GameMap> = {
  'mountain-01': mountain01 as GameMap,
};

export const DEFAULT_MAP_ID = 'mountain-01';

export function loadMap(id: string): GameMap | null {
  return maps[id] ?? null;
}

export function availableMaps(): string[] {
  return Object.keys(maps);
}