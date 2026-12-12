/**
 * How hard a course is allowed to be.
 *
 * The rider has exactly one verb for terrain: a fixed hop. Its height depends
 * on the lean at take-off (~140px upright, ~100px fully forward) and its length
 * on the speed, about a second of flight. Everything here answers one question:
 * standing on the road, can the bike that arrives here get over that?
 *
 * The answer is not just "is the barrier shorter than the hop". Terrain is a
 * sine field, so roughly a third of a course is climbing, and a barrier on a
 * climb is further from the rider than its own height: the launch point sits
 * below the barrier's foot. A 90px wall on a 20-degree climb wants 200px of hop
 * and no leap in the game gets there — the rider is beaten before the start.
 *
 * Shared by the generator, the polish pass and the tests so all three agree.
 */

/** Hop height on a flat road, in road-pixels, measured on the real sim. */
export const HOP_HEIGHT = 140;
/**
 * Room to spare over the crest. A rider who clears a barrier by 13px clips it
 * the moment they arrive airborne or press late, so "just possible" is not the
 * bar; the polished courses leave this much.
 */
export const HOP_MARGIN = 45;
/** Flight time in seconds — how far a hop carries at a given speed. */
export const FLIGHT_S = 1;
/** The stretch of road before a barrier a rider can launch from. */
export const RUNUP = 120;

/** Road height at `x`, or null where the road has stopped (a gap). */
export function groundYAt(map, x) {
  for (const seg of map.terrain) {
    const lo = Math.min(seg.from.x, seg.to.x);
    const hi = Math.max(seg.from.x, seg.to.x);
    if (x >= lo && x <= hi) {
      const t = (x - lo) / Math.max(1, hi - lo);
      return seg.from.y + (seg.to.y - seg.from.y) * t;
    }
  }
  return null;
}

/**
 * Hop needed to clear `obstacle` when launching from `launchX`.
 *
 * `centreX` is where the obstacle meets the road: the map stores `x` as the left
 * edge, and `placeObstacle` sits the base at the centre's ground height. Passing
 * the left edge here would measure the road up to half an obstacle-width away,
 * which on a steep stretch is 10-20px of error either way.
 *
 * Only the centre is sampled. Charging the hop for the far edge as well sounds
 * safer, but a barrier on a descent has its far edge well below the launch, and
 * the rider sails over both ends anyway — that rule flagged ten fine barriers.
 */
export function hopNeeded(map, obstacle, launchX, centreX = obstacle.x + obstacle.width / 2) {
  const launch = groundYAt(map, launchX);
  const road = groundYAt(map, centreX);
  if (launch === null || road === null) return null;
  return launch - (road - obstacle.height);
}

/** The most forgiving hop of the whole run-up — the best chance a rider gets. */
export function bestLaunch(map, obstacle, centreX = obstacle.x + obstacle.width / 2) {
  const near = centreX - obstacle.width / 2;
  let best = Infinity;
  for (let d = 20; d <= RUNUP; d += 10) {
    const need = hopNeeded(map, obstacle, near - d, centreX);
    if (need !== null) best = Math.min(best, need);
  }
  return best;
}

/** Can the hop, with room to spare, get over this barrier from where it stands? */
export function isClearable(map, obstacle, centreX = obstacle.x + obstacle.width / 2) {
  const need = bestLaunch(map, obstacle, centreX);
  if (need === null) return false;
  // Hoping to clear it from the *lowest* point of the run-up is the wrong test:
  // the rider jumps from the best spot, so compare the best spot to the hop.
  return need + HOP_MARGIN <= HOP_HEIGHT;
}

/**
 * The clearance a barrier needs from a gap edge, in pixels of road either side.
 * Shared by the generator, the polish pass and the course tests.
 */
export const CLIFF_CLEARANCE = 40;

/** Does this obstacle's footprint sit dangerously close to a gap edge? */
export function nearCliff(map, obstacle, x = obstacle.x) {
  const right = x + obstacle.width;
  for (const gap of gapsOf(map)) {
    if (right > gap.start - CLIFF_CLEARANCE && x < gap.end + CLIFF_CLEARANCE) return true;
  }
  return false;
}

/** Every gap between terrain segments, as `{start, end}`. */
export function gapsOf(map) {
  const gaps = [];
  for (let i = 1; i < map.terrain.length; i += 1) {
    const prev = map.terrain[i - 1];
    const next = map.terrain[i];
    if (next.from.x > prev.to.x) gaps.push({ start: prev.to.x, end: next.from.x });
  }
  return gaps;
}

/**
 * Slowest arrival that still crosses a gap. A gap has no height to beat, so the
 * only requirement is that the flight carries the bike past the far edge.
 */
export function gapNeedsSpeed(gap) {
  return (gap.end - gap.start + HOP_MARGIN) / FLIGHT_S;
}
