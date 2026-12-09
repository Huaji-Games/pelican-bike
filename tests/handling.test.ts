import test from 'node:test';
import assert from 'node:assert/strict';
import Matter from 'matter-js';
import { Simulation } from '../src/backend/src/game/simulation';
import { PHYSICS } from '../src/backend/src/game/config';

const idle = { pedal: false, lean: 0, jump: false };
const flat = { id: 'handling', name: 'handling', spawn: { x: 500, y: 420 }, finishX: 20000,
  terrain: [{ from: { x: 0, y: 420 }, to: { x: 21000, y: 420 } }], obstacles: [], checkpoints: [500] };
function settled(t: any, map = flat): any {
  const s: any = new Simulation(map, { ...PHYSICS, chaseSpeed: 0, chaseMaxSpeed: 0, killY: 100000 });
  t.after(() => s.dispose());
  for (let i = 0; i < 30; i++) s.step(idle, 1 / 60);
  return s;
}

test('ground drive preserves a collision impulse instead of snapping back to its commanded speed', t => {
  const s = settled(t);
  for (let i = 0; i < 120; i++) s.step({ ...idle, pedal: true }, 1 / 60);
  for (const b of [s.chassis, s.rear, s.front]) Matter.Body.setVelocity(b, { x: -2, y: 0 });
  s.applyDrive(true, 1 / 60);
  assert.ok(s.chassis.velocity.x < -1, 'one drive step must not erase the backward collision impulse');
});

test('fast aligned descent can be balanced for more than the old forced-crash timer', t => {
  const slope = .4;
  const map = { ...flat, terrain: [{ from: { x: 0, y: 220 }, to: { x: 21000, y: 8620 } }] };
  const s = settled(t, map);
  // Put the complete assembly on a long uninterrupted incline at its tangent.
  const angle = Math.atan(slope), center = { ...s.chassis.position };
  const rotation = angle - s.chassis.angle;
  for (const b of [s.chassis, s.rear, s.front]) Matter.Body.rotate(b, rotation, center);
  for (const b of [s.chassis, s.rear, s.front]) Matter.Body.setVelocity(b, { x: 7, y: 2.8 });
  s.driveSpeed = 420;
  for (let i = 0; i < 90 && s.getCrashCount() === 0; i++) {
    const b = s.snapshot('m', i, 'playing').bike;
    const error = Math.atan2(Math.sin(b.angle - angle), Math.cos(b.angle - angle));
    const correction = Math.max(-1, Math.min(1, -error * 6 - s.chassis.angularVelocity * 60 * 1.8 - .45));
    s.step({ ...idle, pedal: true, lean: correction }, 1 / 60);
  }
  assert.equal(s.getCrashCount(), 0, 'speed alone must not force a reset while the rider keeps control');
  assert.ok(s.chassis.position.x > center.x + 400, 'the bike must keep moving down the slope');
});

test('a fast but aligned shallow landing is not punished just for horizontal speed', t => {
  const slope = .35;
  const map = { ...flat, terrain: [{ from: { x: 0, y: 245 }, to: { x: 21000, y: 7595 } }] };
  const s = settled(t, map);
  const angle = Math.atan(slope), center = { ...s.chassis.position };
  const rotation = angle - s.chassis.angle;
  for (const b of [s.chassis, s.rear, s.front]) {
    Matter.Body.rotate(b, rotation, center);
    Matter.Body.setVelocity(b, { x: 8, y: 7.5 });
  }
  s.airborneMs = 200;
  s.driveSpeed = 480;
  s.step({ ...idle, lean: -.4 }, 1 / 60);
  assert.equal(s.getCrashCount(), 0, 'aligned moderate normal impact must survive despite fast forward travel');
});

test('forward lean on a supported descent is not forced into a crash by extra speed torque', t => {
  const map = { ...flat, terrain: [{ from: { x: 0, y: 220 }, to: { x: 21000, y: 8620 } }] };
  const s = settled(t, map);
  s.driveSpeed = 420;
  for (let i = 0; i < 240 && s.getCrashCount() === 0; i++) s.step({ pedal: true, lean: 1, jump: false }, 1 / 60);
  assert.equal(s.getCrashCount(), 0, 'supported wheels and forward lean are not a physical failure by themselves');
});

test('braking reduces downhill speed while an aligned rider remains safe', t => {
  const map = { ...flat, terrain: [{ from: { x: 0, y: 220 }, to: { x: 21000, y: 8620 } }] };
  const s = settled(t, map);
  for (const b of [s.chassis, s.rear, s.front]) Matter.Body.setVelocity(b, { x: 7, y: 2.8 });
  s.driveSpeed = 420;
  const control = (pedal: boolean) => {
    const b = s.snapshot('m', 0, 'playing').bike;
    const correction = Math.max(-1, Math.min(1, -(b.angle - b.slope) * 6 - s.chassis.angularVelocity * 60 * 1.8 - .3));
    s.step({ pedal, lean: correction, jump: false }, 1 / 60);
  };
  for (let i = 0; i < 30; i++) control(true);
  assert.equal(s.snapshot('m', 0, 'playing').bike.descentRisk, 'caution');
  const before = s.snapshot('m', 0, 'playing').bike.speed;
  for (let i = 0; i < 120; i++) control(false);
  const after = s.snapshot('m', 0, 'playing').bike;
  assert.equal(s.getCrashCount(), 0);
  assert.ok(after.speed < before * .6);
  assert.notEqual(after.descentRisk, 'danger');
});
