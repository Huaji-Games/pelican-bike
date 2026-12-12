#!/usr/bin/env node
/**
 * Course bot: can a competent rider get through this course?
 *
 * Runs the real `Simulation` headless at 60Hz with the planner from
 * `course-driver.mjs` and the same 1s chase the room uses, then prints the
 * outcome. Not a test and not a tuner: it is the answer to "反正我目前没过去" that
 * can be re-run after any physics or map change.
 *
 * Run: pnpm sweep [courseId ...]   (default: all six)
 *   VERBOSE=1 pnpm sweep woods-02  -> per-second trace
 *
 * Needs a TypeScript runner because it imports the real backend modules;
 * the root `sweep` script borrows the backend's tsx.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { inflateMap } from '../src/shared/src/types.ts';
import { Simulation } from '../src/backend/src/game/simulation.ts';
import { createDriverState, driveInput, hazardsOf } from './course-driver.mjs';

const MAPS = new URL('../src/backend/maps/', import.meta.url);
const VERBOSE = process.env.VERBOSE === '1';
const MAX_S = Number(process.env.MAX_S ?? 120);

const wanted = process.argv.slice(2);
const ids = wanted.length
  ? wanted
  : readdirSync(MAPS)
      .filter((f) => f.endsWith('.json'))
      .map((f) => f.replace(/\.json$/, ''))
      .sort();

function drive(id) {
  const map = inflateMap(JSON.parse(readFileSync(new URL(`${id}.json`, MAPS), 'utf8')));
  const hazards = hazardsOf(map);
  const sim = new Simulation(map);
  const state = createDriverState();
  const dt = 1 / 60;
  const log = [];
  let prevAngle = 0;
  let prevMs = 0;
  let lastX = map.spawn.x;
  let outcome = null;
  // How much room the pursuer left: the smallest lead in px, and whether the lead
  // was shrinking or recovering when the run ended. A course that ends with a few
  // hundred px to spare is one bad landing away from a loss.
  let minSlack = Infinity;
  let minSlackAt = 0;

  for (let i = 0; i < 60 * MAX_S; i += 1) {
    const snap = sim.snapshot('bot', i, 'playing');
    const bike = snap.bike;
    const secs = (snap.elapsedMs - prevMs) / 1000;
    if (secs > 0) {
      state.angularSpeed =
        Math.atan2(Math.sin(bike.angle - prevAngle), Math.cos(bike.angle - prevAngle)) / secs;
    }
    prevAngle = bike.angle;
    prevMs = snap.elapsedMs;
    if (bike.x < lastX - 40) log.push(`SHOVED ${Math.round(lastX)} -> ${Math.round(bike.x)}`);
    lastX = bike.x;
    const lead = bike.x - snap.chaseX;
    if (lead < minSlack) {
      minSlack = lead;
      minSlackAt = snap.progress;
    }

    const wasHolding = state.holdLeft > 0;
    const input = driveInput(map, bike, hazards, state, 1000 / 60);
    if (!wasHolding && state.holdLeft > 0) {
      const near = hazards.find((h) => h.far > bike.x - 8);
      log.push(
        `JUMP ${Math.round(bike.x)} ${near ? near.kind : '-'} ` +
          `d${near ? Math.round(near.near - bike.x) : '-'} spd${Math.round(bike.speed)}`,
      );
    }
    sim.bodyLean = input.lean;
    sim.step({ pedal: input.pedal, lean: input.lean, jump: input.jump }, dt);

    if (VERBOSE && i % 60 === 0) {
      console.log(
        `t=${(snap.elapsedMs / 1000).toFixed(1)}s x=${Math.round(bike.x)} ` +
          `spd=${Math.round(bike.speed)} ang=${bike.angle.toFixed(2)} ` +
          `gnd=${bike.grounded ? 1 : 0} crash=${snap.crashCount} prog=${Math.round(snap.progress * 100)}%`,
      );
    }

    outcome = sim.getOutcome();
    if (outcome) break;
  }

  const final = sim.snapshot('bot', 0, 'playing');
  sim.dispose();
  return { log, outcome, final, minSlack, minSlackAt };
}

for (const id of ids) {
  const { log, outcome, final, minSlack, minSlackAt } = drive(id);
  const secs = (final.elapsedMs / 1000).toFixed(1);
  const prog = `${Math.round(final.progress * 100)}%`;
  const line = outcome
    ? `${outcome.result} ${outcome.reason} at ${secs}s prog ${prog} crashes ${final.crashCount}`
    : `NO OUTCOME at ${secs}s prog ${prog} crashes ${final.crashCount}`;
  const slack = Number.isFinite(minSlack) ? `${Math.round(minSlack)}px` : '-';
  console.log(
    `${id.padEnd(9)} ${line} | worst lead ${slack} at ${Math.round(minSlackAt * 100)}%`,
  );
  if (VERBOSE) {
    for (const entry of log.slice(-16)) console.log('  ', entry);
  }
}
