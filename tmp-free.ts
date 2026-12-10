import { readFileSync } from 'node:fs';
import Matter from 'matter-js';
import { Simulation } from './src/backend/src/game/simulation';
import { inflateMap } from './src/shared/src/types';
import { PHYSICS } from './src/backend/src/game/config';

const map = inflateMap(JSON.parse(readFileSync(new URL('./src/backend/maps/coast-01.json', import.meta.url), 'utf8')) as any);
const s: any = new Simulation(map);
// Force the bike to the exact stalled pose and then see if the drive can free it.
Matter.Body.setPosition(s.chassis, { x: 6379.2, y: 402.9 });
Matter.Body.setAngle(s.chassis, 0.026);
Matter.Body.setPosition(s.rear, { x: 6323.6, y: 415.4 });
Matter.Body.setPosition(s.front, { x: 6433.6, y: 419.1 });
for (const b of [s.chassis, s.rear, s.front]) Matter.Body.setVelocity(b, { x: 0, y: 0 });
console.log('starting stalled pose: grounded rear=' + s.wheelGrounded(s.rear) + ' front=' + s.wheelGrounded(s.front));
for (let i = 0; i < 600; i++) {
  s.bodyLean = 0;
  s.step({ pedal: true, lean: 0, jump: false }, 1 / 60);
  if (i % 60 === 0) {
    console.log(
      `  f=${i} x=${s.chassis.position.x.toFixed(1)} y=${s.chassis.position.y.toFixed(1)} ` +
      `ang=${s.chassis.angle.toFixed(2)} gnd=${s.wheelGrounded(s.rear) || s.wheelGrounded(s.front) ? 1 : 0} ` +
      `rearY=${s.rear.position.y.toFixed(0)} frontY=${s.front.position.y.toFixed(0)}`,
    );
  }
}
console.log('after 10s: x=', s.chassis.position.x.toFixed(1), 'crashes=', s.getCrashCount());
s.dispose();