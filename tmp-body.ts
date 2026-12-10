import { readFileSync } from 'node:fs';
import { Simulation } from './src/backend/src/game/simulation';
import { inflateMap } from './src/shared/src/types';

const map = inflateMap(JSON.parse(readFileSync(new URL('./src/backend/maps/coast-01.json', import.meta.url), 'utf8')) as any);
const s: any = new Simulation(map);

// Ground height around the stuck point, straight from the terrain.
const groundAt = (x: number) => {
  const seg = map.terrain.find((t: any) => x >= t.from.x && x <= t.to.x);
  return seg ? seg.from.y + (seg.to.y - seg.from.y) * (x - seg.from.x) / (seg.to.x - seg.from.x) : null;
};
console.log('ground around the reef at 6354:');
for (const x of [6300, 6354, 6377, 6400, 6450]) console.log(`  x=${x} ground=${groundAt(x)?.toFixed(1)}`);

console.log('\nobstacle bodies built by the sim:');
for (const body of s.engine.world.bodies) {
  if (!body.isStatic || !body.label || body.label === 'ground') continue;
  const b = body.bounds;
  console.log(`  ${body.label}: x=[${b.min.x.toFixed(0)},${b.max.x.toFixed(0)}] y=[${b.min.y.toFixed(0)},${b.max.y.toFixed(0)}]`);
}
console.log('\nauthored reef:', JSON.stringify(map.obstacles.find((o: any) => o.type === 'reef')));
console.log('terrain segments near 6354:', map.terrain.filter((t: any) => t.to.x > 6200 && t.from.x < 6600).map((t: any) => `[${t.from.x},${t.from.y}]->[${t.to.x},${t.to.y}]`).join(' '));
s.dispose();