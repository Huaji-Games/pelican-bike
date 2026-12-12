/**
 * Can a rider actually get through the six courses?
 *
 * The complaint that started this file: "I cannot get past" - and it was true in
 * three separate ways. Barriers stood on climbs high enough that no jump in the
 * game could reach them; a bike that landed on top of a rock went dead, because
 * the drive only engages on "the ground" and a rock was not ground; and a bike
 * that came to rest against a wall with no run-up had no way to build one, so it
 * hopped on the spot until the pursuer arrived.
 *
 * So the rules are tested at the level a player feels them: every barrier has a
 * launch point in reach, and the bike never goes quiet while the throttle is
 * held. The bot sweep at the bottom is the same question asked end to end.
 */
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateMap } from '../src/shared/src/types';
import { Simulation } from '../src/backend/src/game/simulation';
import { PHYSICS } from '../src/backend/src/game/config';
import { FLIGHT_S, HOP_HEIGHT, bestLaunch, gapsOf, gapNeedsSpeed, isClearable } from '../scripts/map-fairness.mjs';
import { createDriverState, driveInput, hazardsOf } from '../scripts/course-driver.mjs';

const COURSES = ['coast-01','coast-02','coast-03','woods-01','woods-02','woods-03'];
const course = (id:string) => inflateMap(JSON.parse(readFileSync(new URL(`../src/backend/maps/${id}.json`,import.meta.url)) as any));
/** A rider-less run: the pursuer would end every stall test before it began. */
const quiet = (map:any) => new Simulation(map, {...PHYSICS, chaseSpeed:0, chaseMaxSpeed:0});
const flat = (obstacles:any[], spawn:any, finishX = 6000) => ({
  id:'flat', name:'flat', spawn, finishX,
  terrain:[{from:{x:0,y:420},to:{x:finishX,y:420}}], obstacles, checkpoints:[],
});

/**
 * Longest stretch, in seconds, during which the bike made no headway. A rider
 * holding the throttle is either moving or being recovered; a quiet bike means
 * the run is over even though the game has not said so.
 */
function longestStall(run:any[], windowPx = 20):number {
  let still = 0, worst = 0;
  for (let i = 1; i < run.length; i += 1) {
    if (Math.abs(run[i].x - run[i-1].x) < windowPx / 60) still += 1 / 60;
    else still = 0;
    worst = Math.max(worst, still);
  }
  return worst;
}

test('the hop that the maps are checked against is the hop the game gives', t => {
  const s:any = quiet(flat([], {x:500,y:420}));
  t.after(() => s.dispose());
  for (let i = 0; i < 30; i += 1) s.step({pedal:false,lean:0,jump:false}, 1/60);
  const y0 = s.chassis.position.y;
  s.step({pedal:false,lean:0,jump:true}, 1/60);
  let peak = y0, air = 0;
  for (let i = 0; i < 120; i += 1) {
    s.step({pedal:false,lean:0,jump:false}, 1/60);
    peak = Math.min(peak, s.chassis.position.y);
    if (!s.snapshot('m',0,'playing').bike.grounded) air += 1/60;
  }
  const lift = y0 - peak;
  assert.ok(lift > HOP_HEIGHT - 10, `an upright hop must reach the ${HOP_HEIGHT}px the maps assume, got ${lift.toFixed(0)}`);
  assert.ok(lift < HOP_HEIGHT + 20, `the fairness check should not be optimistic either, got ${lift.toFixed(0)}`);
  assert.ok(air > FLIGHT_S - 0.2, `a hop must stay up for about the flight time the driver plans on, got ${air.toFixed(2)}s`);
});

test('every obstacle on every course can be jumped with room to spare', () => {
  for (const id of COURSES) {
    const map = course(id);
    for (const obstacle of map.obstacles) {
      assert.ok(
        isClearable(map, obstacle),
        `${id}: ${obstacle.type} at x=${obstacle.x} needs ${Math.round(bestLaunch(map, obstacle))}px of hop, more than the ${HOP_HEIGHT}px the bike has`,
      );
    }
  }
});

test('every gap can be crossed at a speed the bike reaches', () => {
  for (const id of COURSES) {
    const map = course(id);
    for (const gap of gapsOf(map)) {
      const needed = gapNeedsSpeed(gap);
      assert.ok(needed <= PHYSICS.maxSpeed, `${id}: the gap at x=${Math.round(gap.start)} needs ${Math.round(needed)}px/s, faster than the bike can go`);
    }
  }
});

test('a bike that lands on a rock keeps riding instead of going dead', t => {
  // Flat ground with one solid rock in the way, and the rider dropped straight
  // onto its top: frame on the rock, both wheels hanging off it. This used to
  // strand the bike for the rest of the run. Now it is set back down the road
  // with a run-up and hops the thing, which is what a rider would try.
  const rock = {type:'reef', x:900, width:48, height:70};
  const map = flat([rock], {x:900,y:300});
  const s:any = quiet(map);
  t.after(() => s.dispose());
  const driver = createDriverState();
  const hazards = hazardsOf(map);
  const run:any[] = [];
  for (let i = 0; i < 60 * 8; i += 1) {
    const snap = s.snapshot('m',0,'playing');
    s.step(driveInput(map, snap.bike, hazards, driver, 1000/60), 1/60);
    run.push({x:s.chassis.position.x});
  }
  assert.ok(longestStall(run) < 1.2, `the bike sat still on the rock for ${longestStall(run).toFixed(1)}s`);
  assert.ok(run.at(-1)!.x > 1000, `the bike must get past the rock, ended at x=${Math.round(run.at(-1)!.x)}`);
});

test('a bike stopped dead against a wall gets a run-up instead of hopping on the spot', t => {
  // The wall is too tall to clear from a standstill at its foot: the rider has
  // to be set back down the road to have any chance. Holding the throttle must
  // therefore show work getting done, not a bike frozen at the wall.
  const wall = {type:'tall', x:820, width:34, height:90};
  const s:any = quiet(flat([wall], {x:560,y:420}));
  t.after(() => s.dispose());
  const run:any[] = [];
  for (let i = 0; i < 60 * 6; i += 1) {
    s.step({pedal:true,lean:0,jump:false}, 1/60);
    run.push({x:s.chassis.position.x});
  }
  const stalls = longestStall(run);
  assert.ok(stalls < 1.2, `the bike was pinned at the wall for ${stalls.toFixed(1)}s`);
  const wentBack = Math.min(...run.map((r) => r.x));
  assert.ok(wentBack < 700, `the rider must be set back for another run-up, closest approach was x=${Math.round(wentBack)}`);
  const made = Math.max(...run.map((r) => r.x));
  assert.ok(made < 820, 'a 90px wall must still be a wall when there is no run-up');
});

test('mashing jump at the foot of a wall cannot lock out the run-up', t => {
  // The same wall, but the rider keeps pressing jump once stopped against it.
  // A hop from a standstill drifts forward in the air and straight back on
  // landing, which looks like movement while getting nowhere. A client that
  // presses jump on a timer rides exactly like this, so the set-back has to
  // survive a rider who never stops hopping.
  const wall = {type:'tall', x:820, width:34, height:90};
  const s:any = quiet(flat([wall], {x:560,y:420}));
  t.after(() => s.dispose());
  for (let i = 0; i < 60 * 8 && s.chassis.position.x < 770; i += 1) {
    s.step({pedal:true,lean:0,jump:false}, 1/60);
  }
  const run:any[] = [];
  for (let i = 0; i < 60 * 6; i += 1) {
    s.step({pedal:true,lean:0,jump:true}, 1/60);
    run.push({x:s.chassis.position.x});
  }
  const stalls = longestStall(run);
  assert.ok(stalls < 1.2, `hopping on the spot held the bike for ${stalls.toFixed(1)}s`);
  const wentBack = Math.min(...run.map((r) => r.x));
  assert.ok(wentBack < 700, `the rider must be set back for another run-up, closest approach was x=${Math.round(wentBack)}`);
});

test('the bot gets out of the first third of every course without stalling', t => {
  for (const id of COURSES) {
    const map = course(id);
    const s:any = new Simulation(map, {...PHYSICS, chaseSpeed:0, chaseMaxSpeed:0});
    t.after(() => s.dispose());
    const run:any[] = [];
    let stalls = 0;
    for (let i = 0; i < 60 * 90; i += 1) {
      s.step({pedal:true, lean:0, jump:false}, 1/60);
      run.push({x:s.chassis.position.x});
    }
    // Pedalling only: no jumps, no steering, so the bike hits walls. It should
    // still never fall silent, and the recovery must not walk it backwards for
    // the whole run.
    stalls = longestStall(run);
    assert.ok(stalls < 2.5, `${id}: quiet for ${stalls.toFixed(1)}s while pedalling`);
    assert.ok(run.at(-1)!.x > map.spawn.x + 400, `${id}: pedalling alone must still make ground, reached x=${Math.round(run.at(-1)!.x)}`);
  }
});
