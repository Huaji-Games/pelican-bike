import test from 'node:test';
import assert from 'node:assert/strict';
import Matter from 'matter-js';
import { Simulation } from '../src/backend/src/game/simulation';
import { PHYSICS } from '../src/backend/src/game/config';

const map = { id: 'descent', name: 'descent', spawn: { x: 500, y: 420 }, finishX: 20000,
  terrain: [{ from: { x: 0, y: 220 }, to: { x: 21000, y: 8620 } }], obstacles: [], checkpoints: [500] };
function moving(t: any, speed: number): any {
  const s: any = new Simulation(map, { ...PHYSICS, chaseSpeed: 0, chaseMaxSpeed: 0, killY: 100000,
    accel: 0, downhillAccel: 0, maxSpeed: speed, downhillMaxSpeed: speed });
  t.after(() => s.dispose());
  for (let i = 0; i < 30; i++) s.step({ pedal: false, lean: 0, jump: false }, 1 / 60);
  for (const b of [s.chassis, s.rear, s.front]) Matter.Body.setVelocity(b, { x: speed / 60, y: speed * .4 / 60 });
  s.driveSpeed = speed;
  return s;
}

test('ordinary downhill pace remains a caution rather than a danger state', t => {
  const s = moving(t, 350);
  for (let i = 0; i < 24; i++) s.step({ pedal: true, lean: 0, jump: false }, 1 / 60);
  assert.equal(s.snapshot('m', 24, 'playing').bike.descentRisk, 'caution');
  assert.equal(s.getCrashCount(), 0);
});

test('a short high-speed descent gives time to react before the danger warning', t => {
  const s = moving(t, 480);
  for (let i = 0; i < 15; i++) s.step({ pedal: true, lean: 0, jump: false }, 1 / 60);
  assert.notEqual(s.snapshot('m', 15, 'playing').bike.descentRisk, 'danger');
  assert.equal(s.getCrashCount(), 0);
});
