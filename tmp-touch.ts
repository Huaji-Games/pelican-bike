import { readFileSync } from 'node:fs';
import Matter from 'matter-js';
import { jumpTargets, shouldPedal, balanceInput } from './scripts/course-driver.mjs';
import { Simulation } from './src/backend/src/game/simulation';
import { inflateMap } from './src/shared/src/types';

const map = inflateMap(JSON.parse(readFileSync(new URL('./src/backend/maps/coast-01.json', import.meta.url), 'utf8')) as any);
const s: any = new Simulation(map);
const targets = jumpTargets(map);
let last = 0, lastX = 0, still = 0;
for (let i = 0; i < 4000; i++) {
  const b = s.snapshot('m', i, 'playing').bike;
  const jump = b.canJump && targets.some((x: number) => b.x > x && b.x < x + 45) && i - last > 35;
  if (jump) last = i;
  s.step({ pedal: shouldPedal(map, b), lean: balanceInput(b, s.chassis.angularVelocity * 60), jump }, 1 / 60);
  if (Math.abs(s.chassis.position.x - lastX) < 0.5) still++; else still = 0;
  lastX = s.chassis.position.x;
  if (still > 40) break;
}

// Ask Matter what each body is currently touching.
const near = s.engine.world.bodies.filter((b: any) => {
  if (!b.isStatic) return false;
  const bb = b.bounds;
  return bb.max.x > s.chassis.position.x - 300 && bb.min.x < s.chassis.position.x + 300;
});
console.log('collisions involving the bike parts:');
for (const part of [s.chassis, s.rear, s.front]) {
  const hits = Matter.Query.collides(part, near);
  console.log(`  ${part.label}: ${hits.length} hits -> ${hits.map((h: any) => (h.bodyA === part ? h.bodyB : h.bodyA).label).join(', ') || 'none'}`);
}
console.log('\nnearby static bodies:');
for (const b of near) {
  const bb = b.bounds;
  console.log(`  ${b.label}: x=[${bb.min.x.toFixed(0)},${bb.max.x.toFixed(0)}] y=[${bb.min.y.toFixed(0)},${bb.max.y.toFixed(0)}]`);
}
console.log(`\nchassis at (${s.chassis.position.x.toFixed(1)}, ${s.chassis.position.y.toFixed(1)})`);
s.dispose();