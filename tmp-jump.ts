import { Simulation } from './src/backend/src/game/simulation';
import { PHYSICS } from './src/backend/src/game/config';

const idle = { pedal: false, lean: 0, jump: false };
const flat: any = {
  id: 'flat', name: 'flat', spawn: { x: 500, y: 420 }, finishX: 1e9,
  terrain: [{ from: { x: 0, y: 420 }, to: { x: 1e9, y: 420 } }],
  obstacles: [], checkpoints: [500],
};

// Sample the actual jump arc. Clearance is measured from the lowest point of
// the wheels, because that is what has to clear the top of an obstacle.
function arc(lean: number, speed: number) {
  const s: any = new Simulation(flat, { ...PHYSICS, chaseSpeed: 0, chaseMaxSpeed: 0, killY: 1e9 });
  // Set the posture directly so we can sample the continuum; the slew rate would
  // otherwise saturate every non-zero input to +/-1 within 40 frames.
  for (let i = 0; i < 40; i++) { s.step(idle, 1 / 60); }
  s.bodyLean = lean;
  s.driveSpeed = speed;
  const x0 = s.chassis.position.x;
  const groundY = 420;
  const wheelBottom = () => Math.max(s.rear.position.y, s.front.position.y) + PHYSICS.wheelRadius;
  const baseClear = groundY - wheelBottom();
  s.bodyLean = lean;
  s.step({ ...idle, lean, jump: true }, 1 / 60);
  let peakClear = baseClear, maxX = x0, air = 0;
  for (let i = 0; i < 200; i++) {
    s.step({ ...idle, jump: false }, 1 / 60);
    s.bodyLean = lean;
    const b = s.snapshot('m', i, 'playing').bike;
    peakClear = Math.max(peakClear, groundY - wheelBottom());
    maxX = Math.max(maxX, b.x);
    if (!b.grounded) air++;
  }
  const res = { clear: peakClear, dx: maxX - x0, air };
  s.dispose();
  return res;
}

console.log('=== obstacle clearance vs posture (driveSpeed=0) ===');
console.log('lean   max clearance px   forward px   air');
for (const lean of [-1, -.75, -.5, -.25, 0, .25, .5, .75, 1]) {
  const r = arc(lean, 0);
  console.log(`  ${String(lean).padStart(5)}  ${r.clear.toFixed(0).padStart(16)}  ${r.dx.toFixed(0).padStart(10)}  ${String(r.air).padStart(3)}`);
}

console.log('\n=== same at cruising speed 360 ===');
console.log('lean   max clearance px   forward px   air');
for (const lean of [-1, -.75, -.5, -.25, 0, .25, .5, .75, 1]) {
  const r = arc(lean, 360);
  console.log(`  ${String(lean).padStart(5)}  ${r.clear.toFixed(0).padStart(16)}  ${r.dx.toFixed(0).padStart(10)}  ${String(r.air).padStart(3)}`);
}