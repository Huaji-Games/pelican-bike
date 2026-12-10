import { readFileSync } from 'node:fs';
import { jumpTargets, shouldPedal, balanceInput } from './scripts/course-driver.mjs';
import { Simulation } from './src/backend/src/game/simulation';
import { inflateMap } from './src/shared/src/types';

const map = inflateMap(JSON.parse(readFileSync(new URL('./src/backend/maps/coast-01.json', import.meta.url), 'utf8')) as any);
const s: any = new Simulation(map);
const targets = jumpTargets(map);
let last = 0;
console.log('coast-01 obstacle/jump layout:');
console.log('  jumps targeted at:', targets.map((t: number) => Math.round(t)).join(', '));
console.log('  obstacles:', map.obstacles.map((o: any) => `${o.type}@${o.x}(${o.width}x${o.height})`).join(' '));
console.log('\ntrace (every 20 frames):');
for (let i = 0; i < 4000 && !s.getOutcome(); i++) {
  const b = s.snapshot('m', i, 'playing').bike;
  const jump = b.canJump && targets.some((x: number) => b.x > x && b.x < x + 45) && i - last > 35;
  if (jump) last = i;
  const lean = balanceInput(b, s.chassis.angularVelocity * 60);
  const pedal = shouldPedal(map, b);
  s.step({ pedal, lean, jump }, 1 / 60);
  if (i % 20 === 0 && i > 600 && i < 1400) {
    console.log(
      `  f=${String(i).padStart(4)} x=${b.x.toFixed(0)} spd=${b.speed.toFixed(0)} ang=${b.angle.toFixed(2)} ` +
      `slope=${b.slope.toFixed(2)} lean=${b.lean.toFixed(2)} pedal=${pedal ? 1 : 0} jump=${jump ? 1 : 0} gnd=${b.grounded ? 1 : 0}`,
    );
  }
}
console.log('outcome', s.getOutcome(), 'x=', Math.round(s.chassis.position.x), 'driveSpeed=', s.driveSpeed.toFixed(0));
s.dispose();