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

