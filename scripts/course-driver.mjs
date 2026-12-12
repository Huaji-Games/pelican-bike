// Reproducible coordinated input used by integration tests, not player assistance.
//
// The rider is written as a planner rather than a distance heuristic: for every
// hazard ahead it asks the only question that matters on a bicycle, "can I get
// over that from here, and will I land past it?", and presses jump when the
// answer is yes and pressing now still leaves room to fly.
//
// Two facts from the physics drive the numbers below:
//   * the hop is a fixed impulse, so its height is set by the lean at take-off
//     (~140px upright, ~100px fully forward) and its length by how fast the bike
//     is going when it leaves the ground (~1s of flight);
//   * a climb raises the launch point, so a barrier on a slope needs MORE
//     height than the same barrier on the flat. Waiting until the climb has
//     flattened out is what a good rider does, so the check is re-done every
//     tick against the bike's current ground.
import { FLIGHT_S, gapsOf, groundYAt } from './map-fairness.mjs';

/** Centre-to-centre hop: seconds airborne and how high the wheels get. */
const APEX_S = 0.45;
const BODY_MARGIN = 14;

/** Highest a hop gets, relative to the road it left from. */
export function hopHeight(lean) {
  const forward = Math.min(1, Math.max(-1, lean));
  return 140 - 38 * Math.abs(forward);
}

/**
 * Every hazard in the order the bike meets it, with the edges the planner
 * needs: `near` is the first thing the front wheel touches, `far` the last
 * thing the rear wheel has to clear, and `top` the road height minus the
 * obstacle's height (i.e. the crest, in world coordinates).
 */
export function hazardsOf(map) {
  const obstacles = map.obstacles.map((o) => {
    const half = (o.width ?? 40) / 2;
    const road = groundYAt(map, o.x) ?? 0;
    return {
      kind: o.type,
      near: o.x - half,
      far: o.x + half,
      top: road - (o.height ?? 40),
      height: o.height ?? 40,
    };
  });
  return [...obstacles, ...gapsOf(map).map((g) => ({ kind: 'gap', near: g.start, far: g.end, top: 0, height: 0 }))].sort(
    (a, b) => a.near - b.near,
  );
}

/** Height a hazard demands, measured from the road the bike is standing on. */
function heightNeeded(map, bike, hazard) {
  if (hazard.kind === 'gap') return 0;
  const launch = groundYAt(map, bike.x);
  if (launch === null) return 0;
  // Over a climb the launch road sits below the barrier's foot, so the crest is
  // further away than the obstacle's own height suggests.
  return Math.max(0, launch - hazard.top);
}

/**
 * One tick of input. `state` carries the hop lockout between calls; it is a
 * plain object so a test can reset it without rebuilding anything.
 */
export function driveInput(map, bike, hazards, state, dtMs = 1000 / 60) {
  const speed = Math.max(0, bike.speed ?? 0);
  // How early to press: the bike keeps flying for about a second, so pressing
  // at half a second of travel puts the apex over the barrier.
  const lead = Math.min(420, Math.max(60, speed * APEX_S));
  if (state.holdLeft > 0) state.holdLeft -= dtMs;
  if (state.cooldownMs > 0) state.cooldownMs -= dtMs;

  let lean = balanceLean(bike, state.angularSpeed ?? 0);
  let jump = false;

  // A second press mid-flight is allowed on purpose (the sim only halves its
  // lift): the bot needs it to clear wide beds, and so can a player.
  if (bike.canJump && state.cooldownMs <= 0) {
    for (const hazard of hazards) {
      const nearGap = hazard.near - bike.x;
      if (nearGap > 620) break;
      if (hazard.far < bike.x - 8) continue;

      const clear = hopHeight(0);
      const need = heightNeeded(map, bike, hazard);
      const landsPast = bike.x + speed * FLIGHT_S >= hazard.far + BODY_MARGIN;
      // Upright is the tallest hop, so it is also the safest. A barrier on a
      // climb is only worth jumping for once the road has lifted the bike close
      // enough that the hop still has a comfortable margin over the crest —
      // launching early there means launching from below the barrier's foot and
      // clipping it, which is what used to bounce the rider back down the slope.
      // Only reach for a forward lean when height is not the problem.
      const upright = need + BODY_MARGIN * 2 <= clear;
      const urgent = nearGap <= 55;
      if (nearGap <= lead && (upright || urgent) && (landsPast || urgent)) {
        lean = hazard.kind === 'gap' || need + 40 < clear ? 0.3 : 0;
        jump = true;
        state.cooldownMs = 320;
        state.holdLeft = 90;
        break;
      }
    }
  }

  return {
    pedal: shouldPedal(map, bike),
    lean,
    jump: jump || state.holdLeft > 0,
  };
}

export function createDriverState() {
  return { holdLeft: 0, cooldownMs: 0, angularSpeed: 0 };
}

/** What `jumpTargets` used to be: the x positions worth pressing jump near. */
export function jumpTargets(map) {
  return hazardsOf(map).map((h) => h.near - 120).sort((a, b) => a - b);
}

export function shouldPedal(map, bike) {
  // Only ease off into a genuine descent (positive slope). The old test used
  // `> .28` on the raw slope, which also matched nothing on a climb, but the
  // window was so wide that a slow bike on a steep uphill stopped pedalling and
  // stalled; keep the pedal down unless the bike is already fast downhill.
  const slopeAt = map.terrain.find((seg) => bike.x >= seg.from.x && bike.x <= seg.to.x);
  const slope = slopeAt ? (slopeAt.to.y - slopeAt.from.y) / (slopeAt.to.x - slopeAt.from.x) : 0;
  if (slope > 0.2) return bike.speed < 320; // fast descent: coast, slow descent: keep driving
  return true; // flat or climbing: always pedal
}

// Body lean is the pelican's centre of gravity and it holds where it is left,
// so the driver steers it like a posture: work out the posture that would put
// the frame back on the support angle, then push toward it.
export function balanceLean(bike, angularSpeed) {
  const target = bike.grounded ? bike.slope : 0;
  const error = Math.atan2(Math.sin(bike.angle - target), Math.cos(bike.angle - target));
  // Positive lean pitches the nose down, so a nose-high frame wants a negative
  // posture. Grade drift is a pressure, not a lock, so this can always win.
  return Math.max(-1, Math.min(1, -error * 3 - angularSpeed * 1.2));
}

export function balanceInput(bike, angularSpeed) {
  const desired = balanceLean(bike, angularSpeed);
  const diff = desired - (bike.lean ?? 0);
  return Math.abs(diff) > 0.12 ? Math.sign(diff) : 0;
}
