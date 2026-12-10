import { inflateMap, type GameMap, type RawGameMap } from '@pelicant/shared';
import coast01 from '../../maps/coast-01.json';
import coast02 from '../../maps/coast-02.json';
import coast03 from '../../maps/coast-03.json';
import woods01 from '../../maps/woods-01.json';
import woods02 from '../../maps/woods-02.json';
import woods03 from '../../maps/woods-03.json';

/** Ordered from easiest to hardest; menus list them in this order. */
const maps: Record<string, GameMap> = {
  'coast-01': inflateMap(coast01 as unknown as RawGameMap),
  'coast-02': inflateMap(coast02 as unknown as RawGameMap),
  'coast-03': inflateMap(coast03 as unknown as RawGameMap),
  'woods-01': inflateMap(woods01 as unknown as RawGameMap),
  'woods-02': inflateMap(woods02 as unknown as RawGameMap),
  'woods-03': inflateMap(woods03 as unknown as RawGameMap),
};

export const DEFAULT_MAP_ID = 'coast-01';

export function loadMap(id: string): GameMap | null {
  return maps[id] ?? null;
}

export function availableMaps(): string[] {
  return Object.keys(maps);
}

/** Course list for menus: id, display name, theme and difficulty. */
export function mapSummaries(): { id: string; name: string; biome: string; difficulty: number }[] {
  return Object.entries(maps).map(([id, map]) => ({
    id,
    name: map.name,
    biome: map.biome,
    difficulty: (map as GameMap & { difficulty?: number }).difficulty ?? 0,
  }));
}