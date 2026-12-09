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

test('a forward posture tips the bike over the front on a descent', t => {
  // The body posture is the centre of gravity: on a descent, throwing the weight
  // forward is exactly what rolls the pelican over the front wheel. This is the
  // intended risk the body player has to manage, not an artifact.
  const map = { ...flat, terrain: [{ from: { x: 0, y: 220 }, to: { x: 21000, y: 8620 } }] };
  const s = settled(t, map);
  s.driveSpeed = 420;
  for (let i = 0; i < 240 && s.getCrashCount() === 0; i++) s.step({ pedal: true, lean: 1, jump: false }, 1 / 60);
  assert.equal(s.getCrashCount(), 1, 'holding a full forward posture down a long descent must end in a fall');
});
test('the same forward posture is safe on flat ground', t => {
  // Same input, level grade: there is no hill helping the weight get over the wheel.
  const s = settled(t);
  s.driveSpeed = 420;
  for (let i = 0; i < 240; i++) s.step({ pedal: true, lean: 1, jump: false }, 1 / 60);
  assert.equal(s.getCrashCount(), 0, 'a forward posture must be neutral on level ground');
});
test('a backward posture tips the bike over backwards on a climb', t => {
  // Ground at x=500 is y = 21000 - 500 = 20500, so put the bike on the road.
  const map = { ...flat, spawn: { x: 500, y: 20500 }, terrain: [{ from: { x: 0, y: 21000 }, to: { x: 21000, y: 0 } }] };
  const s = settled(t, map);
  s.driveSpeed = 300;
  for (let i = 0; i < 240 && s.getCrashCount() === 0; i++) s.step({ pedal: true, lean: -1, jump: false }, 1 / 60);
  assert.equal(s.getCrashCount(), 1, 'holding a full backward posture up a long climb must end in a fall');
});
test('a posture that follows the grade survives the same slopes', t => {
  // 30 degree climb with a level lead-in, the shape the real course uses.
  // Steering into the hill (forward on a climb) keeps the weight over the wheels,
  // which is the skill the body player is meant to practise.
  const map = { ...flat, spawn: { x: 500, y: 200 }, terrain: [
    { from: { x: 0, y: 200 }, to: { x: 1000, y: 200 } },
    { from: { x: 1000, y: 200 }, to: { x: 12000, y: 200 - 11000 * .5 } },
  ] };
  const s = settled(t, map);
  s.driveSpeed = 300;
  for (let i = 0; i < 400 && s.getCrashCount() === 0; i++) {
    const b = s.snapshot('m', 0, 'playing').bike;
    const err = Math.atan2(Math.sin(b.angle - b.slope), Math.cos(b.angle - b.slope));
    const desired = Math.max(-1, Math.min(1, -err * 3 - s.chassis.angularVelocity * 60 * 1.2));
    const lean = Math.abs(desired - b.lean) > .12 ? Math.sign(desired - b.lean) : 0;
    s.step({ pedal: true, lean, jump: false }, 1 / 60);
  }
  assert.equal(s.getCrashCount(), 0, 'correcting the posture against the grade must keep the bike up');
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
