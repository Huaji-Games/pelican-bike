/**
 * Death and respawn. These are the rules that decide whether a run continues,
 * so they stay. The exact pixel geometry of a blast arc does not.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/backend/src/game/simulation';
import { PHYSICS } from '../src/backend/src/game/config';

const idle = { pedal:false, lean:0, jump:false };
const G = 420;
const OX = 5000;

function course(obstacles:any[]) {
  return {
    id:'probe', name:'probe', biome:'beach', spawn:{x:100,y:G-38}, finishX:12000,
    terrain:[{from:{x:0,y:G},to:{x:12000,y:G}}],
    obstacles, checkpoints:[100],
  } as any;
}
const spikes = { type:'spikes', x:OX, y:G-22, width:170, height:22 };
const bomb = { type:'bomb', x:OX, y:G-30, width:30, height:30 };

function rideIn(t:any, obstacles:any[]) {
  const s:any = new Simulation(course(obstacles), {...PHYSICS, chaseSpeed:0, chaseMaxSpeed:0, killY:1e9});
  t.after(() => s.dispose());
  for (let i=0;i<30;i++) s.step(idle,1/60);
  for (let i=0;i<3000 && s.chassis.position.x < OX-200;i++) s.step({...idle,pedal:true},1/60);
  return s;
}

test('driving straight into a spike bed kills the rider', t => {
  const s = rideIn(t, [spikes]);
  for (let i=0;i<300 && s.getCrashCount()===0;i++) s.step({...idle,pedal:true},1/60);
  assert.equal(s.getCrashCount(), 1);
  assert.equal(s.snapshot('m',0,'playing').bike.lastCrashReason, 'spikes');
});

test('a well-timed forward hop clears the spikes', t => {
  const s = rideIn(t, [spikes]);
  let jumped = false;
  for (let i=0;i<700;i++) {
    const b = s.snapshot('m',i,'playing').bike;
    const want = !jumped && b.canJump && s.front.position.x > OX - 160;
    if (want) jumped = true;
    s.step({...idle,pedal:true,jump:want},1/60);
  }
  assert.equal(s.getCrashCount(), 0, 'a committed forward jump must clear the spikes');
  assert.ok(s.chassis.position.x > OX + 400, 'and actually get past them');
});

test('a bomb throws the bike but never counts as a death', t => {
  const s = rideIn(t, [bomb]);
  let detonated = false;
  for (let i=0;i<400;i++) {
    const before = s.blastMs;
    s.step({...idle,pedal:true},1/60);
    if (!detonated && before === 0 && s.blastMs > 0) detonated = true;
  }
  assert.ok(detonated, 'the bomb must go off');
  assert.equal(s.getCrashCount(), 0, 'a blast is a setback, not a death');
  assert.equal(s.snapshot('m',0,'playing').bike.lastCrashReason, null);
});

test('a blast sends the pelican tumbling, not just sliding', t => {
  // A bomb should visibly cartwheel the rig: the throw is strong and the blast
  // hands over real angular velocity, which then bleeds off on its own.
  const s = rideIn(t, [bomb]);
  let boomX = 0, peakSpin = 0, rolled = 0;
  let detonated = false;
  let prevAngle = s.chassis.angle;
  for (let i=0;i<400;i++) {
    const before = s.blastMs;
    s.step({...idle,pedal:true},1/60);
    if (!detonated && before === 0 && s.blastMs > 0) {
      detonated = true; boomX = s.chassis.position.x; prevAngle = s.chassis.angle;
      peakSpin = Math.abs(s.chassis.angularVelocity);
    } else if (detonated && s.blastMs > 0) {
      peakSpin = Math.max(peakSpin, Math.abs(s.chassis.angularVelocity));
      rolled += s.chassis.angle - prevAngle;
      prevAngle = s.chassis.angle;
    }
  }
  const thrown = Math.abs(s.chassis.position.x - boomX);
  assert.ok(peakSpin > .2, `the blast must spin the rig, peak was ${peakSpin.toFixed(3)} rad/step`);
  assert.ok(Math.abs(rolled) > 0.6, `the tumble must be visible, rolled ${(rolled*180/Math.PI).toFixed(0)}deg`);
  assert.ok(thrown > 400, `the blast must throw the bike clear, moved ${thrown.toFixed(0)}px`);
});

test('a death freezes the wreck, then respawns just behind it', t => {
  const s:any = rideIn(t, [spikes]);
  let diedAt = -1;
  for (let i=0;i<300 && diedAt<0;i++) { s.step({...idle,pedal:true},1/60); if (s.getCrashCount()>0) diedAt = i; }
  assert.ok(diedAt >= 0, 'the bike should have died on the spikes');
  const deathX = s.chassis.position.x;
  assert.ok(s.snapshot('m',0,'playing').bike.deathHoldMs > 0, 'the hold window must be reported');

  for (let i=0;i<30;i++) s.step({...idle,pedal:true},1/60);
  assert.ok(Math.abs(s.chassis.position.x - deathX) < 2, 'the wreck must stay put while the hold runs');

  for (let i=0;i<90;i++) s.step({...idle,pedal:true},1/60);
  const back = deathX - s.chassis.position.x;
  assert.ok(back > 100, 'the respawn must move the bike back');
  assert.ok(back < PHYSICS.respawnBackoff + 150, `it must not undo more than the backoff, moved ${back.toFixed(0)}`);
  assert.equal(s.snapshot('m',0,'playing').bike.deathHoldMs, 0, 'the hold must clear once it elapses');
});

test('dying does not end the match; only the pursuer does', t => {
  const s:any = rideIn(t, [spikes]);
  for (let i=0;i<200;i++) s.step({...idle,pedal:true},1/60);
  assert.ok(s.getCrashCount() >= 1);
  assert.equal(s.getOutcome(), null, 'a death must not finish the run');
});

/**
 * The death loop that ate whole runs on the woods courses.
 *
 * A rider who died just past a cliff was rolled back 600px — which landed them
 * on the last few pixels of road before the gap, from a standstill. They fell
 * in, died, rolled back onto the lip again, and repeated it until the pursuer
 * caught them. A respawn has to be a place you can ride away from.
 */
test('a respawn next to a cliff leaves room to ride again', t => {
  const GAP = 5000, GAP_END = 5300;
  const map = {
    id:'cliff', name:'cliff', biome:'beach', spawn:{x:100,y:G-38}, finishX:12000,
    terrain:[
      { from:{x:0,y:G}, to:{x:GAP,y:G} },
      { from:{x:GAP_END,y:G}, to:{x:12000,y:G} },
    ],
    obstacles:[{ type:'spikes', x:GAP+600, y:G-22, width:400, height:22 }],
    checkpoints:[100],
  } as any;
  const s:any = new Simulation(map, {...PHYSICS, chaseSpeed:0, chaseMaxSpeed:0, killY:1000});
  t.after(() => s.dispose());

  // Bicycle rule: commit to the hop about a bike length before the lip, once.
  let jumped = false;
  const hop = () => {
    const b = s.snapshot('m',0,'playing').bike;
    const want = !jumped && b.canJump && s.front.position.x > GAP - 70;
    if (want) jumped = true;
    return want;
  };

  // Hop the cliff and die on the spikes waiting 600px past it.
  let guard = 0;
  while (s.getCrashCount() === 0 && guard++ < 3000) s.step({...idle, pedal:true, jump:hop()}, 1/60);
  assert.equal(s.getCrashCount(), 1, 'the ride should reach the spikes after hopping the cliff');

  // Let the death beat run out.
  for (let i=0;i<120;i++) s.step(idle,1/60);
  const x = s.chassis.position.x;
  assert.equal(s.snapshot('m',0,'playing').bike.deathHoldMs, 0, 'the respawn must have happened');

  // Where it lands has to be a launch pad, not a lip: a 300px cliff needs a real
  // run-up, not the three pixels the rollback used to leave behind.
  assert.ok(x + 90 < GAP, `respawn at ${x.toFixed(0)} must leave road before the cliff at ${GAP}`);
  assert.ok(GAP - x >= 380, `only ${(GAP-x).toFixed(0)}px of run-up for a ${GAP_END-GAP}px cliff`);

  // And the proof is that it can get back across without dying again.
  jumped = false;
  guard = 0;
  while (s.chassis.position.x < GAP_END + 40 && guard++ < 900) {
    s.step({...idle, pedal:true, jump:hop()}, 1/60);
  }
  assert.ok(s.chassis.position.x > GAP_END, 'the respawn must be able to cross the cliff again');
  assert.equal(s.getCrashCount(), 1, 'crossing back must not cost another life');
});

test('a respawn is not dropped on top of a hazard bed', t => {
  const s:any = rideIn(t, [spikes]);
  for (let i=0;i<300 && s.getCrashCount()===0;i++) s.step({...idle,pedal:true},1/60);
  for (let i=0;i<120;i++) s.step(idle,1/60);
  const x = s.chassis.position.x;
  assert.ok(x + 40 < OX, `respawn at ${x.toFixed(0)} must clear the spikes at ${OX}`);
});
