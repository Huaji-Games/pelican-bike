import test from 'node:test';
import assert from 'node:assert/strict';
import Matter from 'matter-js';
import { inflateMap } from '../src/shared/src/types';
import { Simulation } from '../src/backend/src/game/simulation';
import { PHYSICS } from '../src/backend/src/game/config';
import { readFileSync } from 'node:fs';
import { jumpTargets } from '../scripts/course-driver.mjs';

const flat = { id: 'speed', name: 'speed', spawn: { x: 500, y: 420 }, finishX: 20000,
  terrain: [{ from: { x: 0, y: 420 }, to: { x: 21000, y: 420 } }], obstacles: [], checkpoints: [500] };
const idle = { pedal: false, lean: 0, jump: false };
function settled(t: any, map = flat): any {
  const s: any = new Simulation(map, { ...PHYSICS, chaseSpeed: 0, chaseMaxSpeed: 0, killY: 100000 });
  t.after(() => s.dispose());
  for (let i = 0; i < 30; i++) s.step(idle, 1 / 60);
  return s;
}

test('a large landing-speed number cannot reset an upright bike before a physical failure', t => {
  const s = settled(t);
  for (const b of [s.chassis, s.rear, s.front]) Matter.Body.setVelocity(b, { x: 10, y: 14 });
  s.airborneMs = 200; // Reproduce the old landing classifier's boundary.
  s.step(idle, 1 / 60);
  assert.equal(s.getCrashCount(), 0, 'impact speed alone must not trigger a checkpoint teleport');
  assert.equal(s.snapshot('m', 1, 'playing').bike.lastCrashReason, null);
});

test('sustained fast downhill riding has no artificial overspeed danger state', t => {
  const map = { ...flat, terrain: [{ from: { x: 0, y: 220 }, to: { x: 21000, y: 8620 } }] };
  const s = settled(t, map);
  for (const b of [s.chassis, s.rear, s.front]) Matter.Body.setVelocity(b, { x: 8, y: 3.2 });
  s.driveSpeed = 480;
  for (let i = 0; i < 90; i++) {
    const b = s.snapshot('m', i, 'playing').bike;
    const lean = Math.max(-1, Math.min(1, -(b.angle - b.slope) * 6 - s.chassis.angularVelocity * 60 * 1.8));
    s.step({ pedal: true, lean, jump: false }, 1 / 60);
  }
  assert.equal(s.getCrashCount(), 0);
  assert.equal(s.snapshot('m', 90, 'playing').bike.descentRisk, 'caution');
});

test('the first real-course hill does not reset a rider just for speed', t => {
  const map = inflateMap(JSON.parse(readFileSync(new URL('../src/backend/maps/coast-01.json', import.meta.url)) as any));
  const s: any = new Simulation(map);
  t.after(() => s.dispose());
  const targets = jumpTargets(map);
  let lastJump = -100;
  for (let i = 0; i < 900 && !s.getOutcome() && s.chassis.position.x < 2800; i++) {
    const b = s.snapshot('m', i, 'playing').bike;
    const jump = b.canJump && i - lastJump > 35 && targets.some((x: number) => b.x > x && b.x < x + 45);
    if (jump) lastJump = i;
    // Posture is the centre of gravity, so the body player has to steer it:
    // pinning it at zero while the hill drags it backwards is what tips the bike.
    const err = Math.atan2(Math.sin(b.angle - b.slope), Math.cos(b.angle - b.slope));
    const desired = Math.max(-1, Math.min(1, -err * 3 - s.chassis.angularVelocity * 60 * 1.2));
    const lean = Math.abs(desired - b.lean) > .12 ? Math.sign(desired - b.lean) : 0;
    s.step({ pedal: true, lean, jump }, 1 / 60);
  }
  assert.equal(s.getCrashCount(), 0, 'speed alone must not reset a rider who steers the posture');
  assert.ok(s.chassis.position.x >= 2800, 'pass the first hill and gap with no hidden speed reset');
});
