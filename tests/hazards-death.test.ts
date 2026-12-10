import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/backend/src/game/simulation';
import { PHYSICS } from '../src/backend/src/game/config';

const idle = { pedal: false, lean: 0, jump: false };
const G = 420;
const OX = 5000;

function course(obstacles: any[]) {
  return {
    id: 'probe', name: 'probe', biome: 'beach', spawn: { x: 100, y: G - 38 }, finishX: 12000,
    terrain: [{ from: { x: 0, y: G }, to: { x: 12000, y: G } }],
    obstacles, checkpoints: [100],
  } as any;
}

test('a death freezes the wreck for a beat before the checkpoint snap', () => {
  const s: any = new Simulation(course([{ type: 'spikes', x: OX, y: G - 22, width: 170, height: 22 }]), {
    ...PHYSICS, chaseSpeed: 0, chaseMaxSpeed: 0, killY: 1e9,
  });
  for (let i = 0; i < 30; i++) s.step(idle, 1 / 60);
  for (let i = 0; i < 3000 && s.chassis.position.x < OX - 200; i++) s.step({ ...idle, pedal: true }, 1 / 60);
  // Ride into the spikes.
  let diedAt = -1;
  for (let i = 0; i < 300 && diedAt < 0; i++) {
    s.step({ ...idle, pedal: true }, 1 / 60);
    if (s.getCrashCount() > 0) diedAt = i;
  }
  assert.ok(diedAt >= 0, 'the bike should have died on the spikes');
  const deathX = s.chassis.position.x;
  const hold = s.snapshot('m', 0, 'playing').bike.deathHoldMs;
  assert.ok(hold > 0 && hold <= PHYSICS.deathHoldMs, 'the snapshot must report the hold window');

  // Part way through the hold the wreck has not moved yet.
  for (let i = 0; i < 30; i++) s.step({ ...idle, pedal: true }, 1 / 60);
  assert.ok(Math.abs(s.chassis.position.x - deathX) < 2, 'the wreck must stay put while the hold runs');

  // After the hold the bike is back at the checkpoint.
  for (let i = 0; i < 60; i++) s.step({ ...idle, pedal: true }, 1 / 60);
  assert.ok(s.chassis.position.x < deathX - 200, 'the bike must snap back to the checkpoint after the hold');
  assert.equal(s.snapshot('m', 0, 'playing').bike.deathHoldMs, 0, 'the hold must clear once it elapses');
  s.dispose();
});

/** Drive at an obstacle, optionally hopping with a given posture. */
function run(obstacle: any, jump: boolean, lean = 0, lead = 200) {
  const s: any = new Simulation(course([obstacle]), {
    ...PHYSICS, chaseSpeed: 0, chaseMaxSpeed: 0, killY: 1e9,
  });
  for (let i = 0; i < 30; i++) s.step(idle, 1 / 60);
  for (let i = 0; i < 3000 && s.chassis.position.x < OX - 900; i++) s.step({ ...idle, pedal: true }, 1 / 60);
  for (let i = 0; i < 25; i++) { s.bodyLean = lean; s.step({ ...idle, pedal: true }, 1 / 60); }
  let jumped = false;
  let peakY = 1e9;
  for (let i = 0; i < 700; i++) {
    s.bodyLean = lean;
    const b = s.snapshot('m', i, 'playing').bike;
    const wantJump = jump && !jumped && b.canJump && s.front.position.x > OX - lead;
    if (wantJump) jumped = true;
    s.step({ ...idle, pedal: true, jump: wantJump }, 1 / 60);
    peakY = Math.min(peakY, s.chassis.position.y);
  }
  const result = {
    crashes: s.getCrashCount(),
    reason: s.snapshot('m', 0, 'playing').bike.lastCrashReason,
    x: s.chassis.position.x,
    peakY,
    crashed: s.getCrashCount() > 0,
  };
  s.dispose();
  return result;
}

const spikes = { type: 'spikes', x: OX, y: G - 22, width: 170, height: 22 };
const bomb = { type: 'bomb', x: OX, y: G - 30, width: 30, height: 30 };

test('spikes kill a bike that drives straight into them', () => {
  const r = run(spikes, false);
  assert.equal(r.crashed, true, 'driving through a spike bed must kill');
  assert.equal(r.reason, 'spikes');
});

test('spikes can be crossed with a well-timed forward hop', () => {
  const r = run(spikes, true, 1, 160);
  assert.equal(r.crashed, false, 'a committed forward jump must clear the spikes');
  assert.ok(r.x > OX + 400, 'and actually get past them');
});

test('a bomb throws the bike but does not kill it', () => {
  // A bomb is a setback, not a death: no respawn, no crashCount, the team just
  // loses distance and control for a moment.
  const s: any = new Simulation(course([bomb]), {
    ...PHYSICS, chaseSpeed: 0, chaseMaxSpeed: 0, killY: 1e9,
  });
  for (let i = 0; i < 30; i++) s.step(idle, 1 / 60);
  for (let i = 0; i < 3000 && s.chassis.position.x < OX - 200; i++) s.step({ ...idle, pedal: true }, 1 / 60);

  let boomX = 0, boomY = 0, away = 0, highY = Infinity, blastFrames = 0;
  let detonated = false, minXAfter = Infinity;
  const bombCentre = bomb.x + bomb.width / 2;
  for (let i = 0; i < 400; i++) {
    const before = s.blastMs;
    s.step({ ...idle, pedal: true }, 1 / 60);
    if (!detonated && before === 0 && s.blastMs > 0) {
      detonated = true; boomX = s.chassis.position.x; boomY = s.chassis.position.y;
    }
    if (detonated) {
      minXAfter = Math.min(minXAfter, s.chassis.position.x);
      if (s.blastMs > 0) {
        blastFrames += 1;
        // Distance travelled away from the bomb centre, whichever side it is on.
        away = Math.max(away, Math.abs(s.chassis.position.x - bombCentre) - Math.abs(boomX - bombCentre));
        highY = Math.min(highY, s.chassis.position.y);
      }
    }
  }
  assert.equal(detonated, true, 'the bomb must go off');
  assert.ok(blastFrames > 20, 'the bike must stay airborne for a visible beat, not vanish in one frame');
  assert.ok(boomY - highY > 60, `the blast must lift the bike, rose only ${(boomY - highY).toFixed(0)}px`);
  // The bike always meets the bomb from behind, so "away" means backwards here;
  // any direction is fine as long as it gets thrown clear of the blast centre.
  assert.ok(away > 200, `the blast must throw the bike away from the bomb, moved only ${away.toFixed(0)}px`);
  // The whole point: none of that counts as a death or a reset.
  assert.equal(s.getCrashCount(), 0, 'a bomb must not count as a death');
  assert.equal(s.snapshot('m', 0, 'playing').bike.lastCrashReason, null, 'a bomb must not report a crash reason');
  // No shortcut back to the spawn, but being knocked backwards by its own blast
  // is allowed: the push follows the contact normal.
  assert.ok(minXAfter > 100 + 150, 'a bomb must never teleport the bike back to the spawn point');
  s.dispose();
});

test('a clean hop clears a bomb', () => {
  const r = run(bomb, true, 0, 200);
  assert.equal(r.crashed, false, 'an unhurried hop must clear a single bomb');
  assert.ok(r.x > OX + 400);
});

test('deaths are not losses: the run keeps going from the checkpoint', () => {
  const s: any = new Simulation(course([spikes]), {
    ...PHYSICS, chaseSpeed: 0, chaseMaxSpeed: 0, killY: 1e9,
  });
  for (let i = 0; i < 30; i++) s.step(idle, 1 / 60);
  for (let i = 0; i < 3000 && s.chassis.position.x < OX - 200; i++) s.step({ ...idle, pedal: true }, 1 / 60);
  for (let i = 0; i < 200; i++) s.step({ ...idle, pedal: true }, 1 / 60);
  assert.equal(s.getCrashCount(), 1, 'the bike should have died on the spikes');
  assert.equal(s.getOutcome(), null, 'dying must not end the match; only the pursuer does');
  // It respawns at the checkpoint and can drive again.
  const x = s.chassis.position.x;
  for (let i = 0; i < 120; i++) s.step({ ...idle, pedal: true }, 1 / 60);
  assert.ok(s.chassis.position.x > x, 'the bike must keep moving after respawning');
  s.dispose();
});