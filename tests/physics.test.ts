/**
 * Core riding rules: the handful of behaviours a player would notice instantly
 * if they broke. Detailed curve shapes and per-degree response tables are left
 * to eyeballing the game; only the invariants are pinned here.
 */
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import Matter from 'matter-js';
import { inflateMap } from '../src/shared/src/types';
import { Simulation } from '../src/backend/src/game/simulation';
import { PHYSICS } from '../src/backend/src/game/config';

const map = { id:'physics', name:'physics', spawn:{x:500,y:420}, finishX:10000,
  terrain:[{from:{x:0,y:420},to:{x:11000,y:420}}], obstacles:[], checkpoints:[500] };
const idle = { pedal:false, lean:0, jump:false };

function sim(t:any) {
  const s:any = new Simulation(map, {...PHYSICS, chaseSpeed:0, chaseMaxSpeed:0});
  t.after(()=>s.dispose());
  for (let i=0;i<30;i++) s.step(idle,1/60);
  return s;
}
const bike = (s:any) => s.snapshot('m',0,'playing').bike;
const lift = (s:any) => { for (const b of [s.chassis,s.rear,s.front]) Matter.Body.translate(b,{x:0,y:-250}); };

test('the throttle speeds the bike up and releasing rolls it to a stop', t => {
  const s = sim(t);
  for (let i=0;i<150;i++) s.step({...idle,pedal:true},1/60);
  assert.ok(s.chassis.velocity.x > 3, 'holding the throttle must build speed');
  s.step(idle,1/60);
  assert.ok(s.chassis.velocity.x > 3*.7, 'releasing must not brake instantly');
  for (let i=0;i<180;i++) s.step(idle,1/60);
  assert.ok(Math.abs(s.chassis.velocity.x) < .5, 'the bike must eventually coast to a stop');
});

test('a jump lifts the bike and the beak gives no free forward push', t => {
  const s = sim(t);
  const y = s.chassis.position.y;
  s.step({...idle,jump:true},1/60);
  for (let i=0;i<8;i++) s.step(idle,1/60);
  assert.ok(s.chassis.position.y < y - 20, 'the jump must actually leave the ground');
  assert.ok(Math.abs(s.chassis.velocity.x) < .5, 'a standing jump must not launch the bike forwards');
});

test('the jump is gated by the cooldown only, never by ground contact', t => {
  const s = sim(t);
  s.step({...idle,jump:true},1/60);
  assert.equal(bike(s).jumpCount,1);
  assert.equal(bike(s).jumpStatus,'cooldown');
  lift(s);
  for (let i=0;i<24;i++) s.step(idle,1/60);
  assert.equal(bike(s).grounded, false, 'the rig is hanging in the air');
  assert.equal(bike(s).canJump, true, 'midair must still allow a jump');
  s.step({...idle,jump:true},1/60);
  assert.equal(bike(s).jumpCount, 2, 'a second jump must fire once the cooldown is up');
});

test('body lean steers the jump: forward carries forward, backward pushes back', t => {
  for (const lean of [1,-1]) {
    const s = sim(t);
    for (let i=0;i<20;i++) s.step({...idle,lean},1/60);
    const x0 = s.chassis.position.x;
    s.step({...idle,lean,jump:true},1/60);
    for (let i=0;i<40;i++) s.step({...idle,lean},1/60);
    assert.ok((s.chassis.position.x - x0) * lean > 60, `lean ${lean} must carry the jump that way`);
    assert.equal(s.getCrashCount(), 0, 'steering a jump must not tumble the bike');
  }
});

test('leaning alone never drives the bike and never flips it', t => {
  const s = sim(t);
  for (let i=0;i<60;i++) s.step({...idle,lean:1},1/60);
  assert.ok(Math.abs(s.chassis.velocity.x) < 1, 'a lean is not a throttle');
  s.step({...idle,lean:1,jump:true},1/60);
  let peak = 0;
  for (let i=0;i<90;i++) {
    s.step({...idle,lean:1},1/60);
    if (Math.abs(s.chassis.angle) > Math.abs(peak)) peak = s.chassis.angle;
  }
  assert.ok(Math.abs(peak) < 1.3, `a held lean must stay under the crash angle, got ${peak.toFixed(2)}`);
  assert.equal(s.getCrashCount(), 0);
});

test('pedalling in midair adds no horizontal speed', t => {
  const a = sim(t), b = sim(t);
  lift(a); lift(b);
  for (const s of [a,b]) for (const body of [s.chassis,s.rear,s.front]) Matter.Body.setVelocity(body,{x:5,y:-3});
  for (let i=0;i<12;i++) { a.step({...idle,pedal:true},1/60); b.step(idle,1/60); }
  assert.ok(Math.abs(a.chassis.velocity.x - b.chassis.velocity.x) < .01, 'the wheels cannot grip air');
});

test('upright hops go higher than leaning hops', t => {
  const measure = (lean:number) => {
    const s = sim(t);
    s.bodyLean = lean;
    const y0 = s.chassis.position.y;
    s.step({...idle,lean,jump:true},1/60);
    let peak = y0;
    for (let i=0;i<160;i++) { s.bodyLean = lean; s.step({...idle,jump:false},1/60); peak = Math.min(peak,bike(s).y); }
    return y0 - peak;
  };
  const upright = measure(0), forward = measure(1);
  assert.ok(upright > forward + 20, `upright must clear more height (${upright.toFixed(0)} vs ${forward.toFixed(0)})`);
});

test('pedalling alone cannot beat the first course', t => {
  const course = inflateMap(JSON.parse(readFileSync(new URL('../src/backend/maps/coast-01.json',import.meta.url)) as any));
  const s = new Simulation(course);
  try {
    for (let i=0;i<6000 && !s.getOutcome();i++) s.step({...idle,pedal:true},1/60);
    assert.equal(s.getOutcome()?.result, 'lose', 'the pursuer must catch a rider who never jumps or steers');
  } finally { s.dispose(); }
});
