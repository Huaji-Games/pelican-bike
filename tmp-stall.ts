import { readFileSync } from 'node:fs';
import { jumpTargets, shouldPedal, balanceInput } from './scripts/course-driver.mjs';
import { Simulation } from './src/backend/src/game/simulation';
import { inflateMap } from './src/shared/src/types';

const map = inflateMap(JSON.parse(readFileSync(new URL('./src/backend/maps/coast-01.json', import.meta.url), 'utf8')) as any);
const s: any = new Simulation(map);
const targets = jumpTargets(map);
let last = 0;
// Run until the bike stops making progress.
let lastX = 0, stillFrames = 0;
for (let i = 0; i < 4000; i++) {
  const b = s.snapshot('m', i, 'playing').bike;
  const jump = b.canJump && targets.some((x: number) => b.x > x && b.x < x + 45) && i - last > 35;
  if (jump) last = i;
  s.step({ pedal: shouldPedal(map, b), lean: balanceInput(b, s.chassis.angularVelocity * 60), jump }, 1 / 60);
  if (Math.abs(s.chassis.position.x - lastX) < 0.5) stillFrames++; else stillFrames = 0;
  lastX = s.chassis.position.x;
  if (stillFrames > 40) {
    console.log(`stalled at frame ${i}, x=${s.chassis.position.x.toFixed(1)}`);
    const b = s.snapshot('m,', i, 'playing').bike;
    console.log(`  chassis y=${s.chassis.position.y.toFixed(1)} angle=${s.chassis.angle.toFixed(3)}`);
    console.log(`  rear  x=${s.rear.position.x.toFixed(1)} y=${s.rear.position.y.toFixed(1)} v=(${s.rear.velocity.x.toFixed(2)},${s.rear.velocity.y.toFixed(2)})`);
    console.log(`  front x=${s.front.position.x.toFixed(1)} y=${s.front.position.y.toFixed(1)} v=(${s.front.velocity.x.toFixed(2)},${s.front.velocity.y.toFixed(2)})`);
    console.log(`  driveSpeed=${s.driveSpeed.toFixed(0)} bodyLean=${s.bodyLean.toFixed(2)}`);
    console.log(`  wheelGrounded rear=${s.wheelGrounded(s.rear)} front=${s.wheelGrounded(s.front)}`);
    // What ground is under each wheel?
    const groundUnder = (x: number) => {
      const seg = map.terrain.find((t: any) => x >= t.from.x && x <= t.to.x);
      return seg ? seg.from.y + (seg.to.y - seg.from.y) * (x - seg.from.x) / (seg.to.x - seg.from.x) : null;
    };
    console.log(`  ground under rear (${s.rear.position.x.toFixed(0)})=${groundUnder(s.rear.position.x)?.toFixed(1)} front (${s.front.position.x.toFixed(0)})=${groundUnder(s.front.position.x)?.toFixed(1)}`);
    break;
  }
}
s.dispose();