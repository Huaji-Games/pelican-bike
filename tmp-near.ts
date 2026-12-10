import { readFileSync } from 'node:fs';
import { Simulation } from './src/backend/src/game/simulation';
import { inflateMap } from './src/shared/src/types';

const map = inflateMap(JSON.parse(readFileSync(new URL('./src/backend/maps/coast-01.json', import.meta.url), 'utf8')) as any);
const s: any = new Simulation(map);

// Print every static body near the stall so we can see what the wheels rest on.
console.log('static bodies within 300px of x=6380:');
for (const body of s.engine.world.bodies) {
  if (!body.isStatic) continue;
  const b = body.bounds;
  if (b.min.x > 6700 || b.max.x < 6100) continue;
  console.log(`  ${body.label}: x=[${b.min.x.toFixed(0)},${b.max.x.toFixed(0)}] y=[${b.min.y.toFixed(0)},${b.max.y.toFixed(0)}] verts=${body.vertices.length}`);
}
console.log('\nterrain segments near the stall:');
for (const seg of map.terrain) {
  if (seg.to.x < 6100 || seg.from.x > 6800) continue;
  console.log(`  [${seg.from.x},${seg.from.y}] -> [${seg.to.x},${seg.to.y}]`);
}
s.dispose();