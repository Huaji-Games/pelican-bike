#!/usr/bin/env node
// Course generator.
//
// Terrain is a smooth elevation curve sampled into short segments, so hills and
// dips are rounded instead of the old hand-written angular breakpoints. Every
// course is a single place with one fixed backdrop.
//
// Run: node scripts/gen-maps.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// The same reachability rules the polish pass and the tests use, so a regenerated
// course cannot come out with a wall the rider cannot hop.
import { isClearable } from './map-fairness.mjs';

const MAPS_DIR = join(dirname(fileURLToPath(import.meta.url)), '../src/backend/maps');

const LENGTH = 25000;
// Sampling step. The terrain is a smooth curve, so 40px bought resolution nobody
// can see while making each map ~1000 segments long; 80px halves the file and
// still reads as a curve under a 24px wheel.
const SEG = 80;
const GROUND = 420; // baseline ground height

/** Smooth deterministic noise in [-1,1]; a couple of sines is plenty for hills. */
function wave(x, { terms = [[1, 1]], seed = 0 } = {}) {
  let sum = 0;
  for (const [freq, amp] of terms) sum += Math.sin(x * freq + seed * 1.7) * amp;
  return sum;
}

/**
 * Course profiles. `grade` is the steepest slope the curve may reach (as a
 * gradient, so 0.18 is about 10 degrees); amplitudes are derived from it so the
 * numbers stay readable. `waves` are wavelengths in px, longest first.
 */
const COURSES = [
  {
    id: 'coast-01', name: '初见海岸', biome: 'beach', difficulty: 1,
    profile: { grade: .10, waves: [7200, 2600], gaps: 4 },
    obstacles: { tall: 2, spikes: 1, bomb: 1, reef: 2, driftwood: 1, tide: 1 },
  },
  {
    id: 'coast-02', name: '碎浪缓坡', biome: 'beach', difficulty: 2,
    profile: { grade: .17, waves: [6400, 2400], gaps: 6 },
    obstacles: { tall: 3, spikes: 2, bomb: 1, reef: 2, driftwood: 2, tide: 2, thorns: 1 },
  },
  {
    id: 'coast-03', name: '涨潮礁道', biome: 'beach', difficulty: 3,
    profile: { grade: .24, waves: [5600, 2100, 900], gaps: 8 },
    obstacles: { tall: 4, spikes: 3, bomb: 2, reef: 3, driftwood: 2, tide: 3, thorns: 2 },
  },
  {
    id: 'woods-01', name: '林缘小径', biome: 'forest', difficulty: 4,
    profile: { grade: .32, waves: [5000, 1900, 800], gaps: 10 },
    obstacles: { tall: 4, spikes: 3, bomb: 2, root: 3, log: 2, thorns: 2, driftwood: 1 },
  },
  {
    id: 'woods-02', name: '深林盘根', biome: 'forest', difficulty: 5,
    profile: { grade: .44, waves: [4400, 1700, 720], gaps: 12 },
    obstacles: { tall: 5, spikes: 4, bomb: 3, root: 4, log: 3, thorns: 3 },
  },
  {
    id: 'woods-03', name: '断木绝岭', biome: 'forest', difficulty: 6,
    profile: { grade: .57, waves: [3900, 1500, 640], gaps: 14 },
    obstacles: { tall: 6, spikes: 5, bomb: 4, root: 4, log: 4, thorns: 4 },
  },
];

/** Turn wavelengths + target grade into sine terms whose slopes add to `grade`. */
function profileTerms({ grade, waves }) {
  // Slope of A*sin(2*pi*x/L) peaks at 2*pi*A/L, so A = slope*L/(2*pi).
  // The weights fall off fast so the long wave dominates: that keeps the slope
  // continuous instead of letting the short ripples add sharp kinks.
  const weights = waves.map((_, i) => [1, .3, .1][i] ?? .05);
  const total = weights.reduce((a, b) => a + b, 0);
  return waves.map((L, i) => {
    const share = grade * (weights[i] / total);
    return [2 * Math.PI / L, (share * L) / (2 * Math.PI)];
  });
}

/** Build the elevation curve, keeping the spawn area flat so the bike settles. */
function heightAt(x, profile) {
  if (x < 700) return GROUND; // flat run-up
  const fade = Math.min(1, (x - 700) / 2200); // ease the profile in
  const swing = wave(x, { terms: profile.terms });
  return GROUND - swing * fade;
}

/** Sample the curve into evenly spaced terrain segments, with cliff gaps. */
function buildTerrain(profile, gapsWanted, rng) {
  // Choose where the cliffs go first, evenly spread with jitter, then sample
  // around them. Sampling first and dropping segments randomly produced far too
  // many holes and left no room to land between them.
  const cliffs = [];
  const span = (LENGTH - 6000) / gapsWanted;
  for (let i = 0; i < gapsWanted; i++) {
    const center = 4500 + span * (i + .5) + (rng() - .5) * span * .5;
    cliffs.push({ start: Math.round(center), width: 80 + Math.round(rng() * 90) });
  }
  cliffs.sort((a, b) => a.start - b.start);

  // Walk in fixed steps and never emit a stub: a cliff that would leave a
  // sliver of terrain shorter than half a step is absorbed into the gap instead,
  // because a 3px rigid body under a wheel feels like a brick.
  const terrain = [];
  let x = 0;
  let next = 0;
  while (x < LENGTH) {
    const cliff = cliffs[next];
    if (cliff && x >= cliff.start && x < cliff.start + cliff.width) {
      x = cliff.start + cliff.width; // air
      next++;
      continue;
    }
    let end = x + SEG;
    if (cliff) {
      // Stop at the cliff, but only if that leaves a usable run of ground.
      if (cliff.start - x >= SEG * .5) end = Math.min(end, cliff.start);
      else { x = cliff.start + cliff.width; next++; continue; }
    }
    const y1 = heightAt(x, profile);
    const y2 = heightAt(end, profile);
    terrain.push({ from: { x, y: round(y1) }, to: { x: end, y: round(y2) } });
    x = end;
  }
  return { terrain, gaps: cliffs };
}

function round(v) {
  return Math.round(v * 10) / 10;
}

/** Deterministic RNG so regenerating the maps produces identical files. */
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Place obstacles along the course.
 *
 * Only `x` is written. Height above the road and the tilt of the obstacle are
 * derived from the terrain at load time (`placeObstacles` in the shared types),
 * so an obstacle can stand on a climb or a descent just as well as on flat
 * ground. The old format stored a `y`, which meant every obstacle had to be
 * horizontal — a box with a fixed y is either floating or buried the moment the
 * road slopes underneath it.
 */
function buildObstacles(course, terrain, gaps, checkpoints, rng) {
  const obstacles = [];
  const groundAt = (x) => {
    const seg = terrain.find((s) => x >= s.from.x && x <= s.to.x);
    return seg ? seg.from.y + (seg.to.y - seg.from.y) * (x - seg.from.x) / (seg.to.x - seg.from.x) : null;
  };

  const specs = {
    // Design reference: a tall barrier is only clearable from an upright hop.
    tall: () => ({ width: 34, height: 90 }),
    // Spikes kill on contact and are wide enough that only a committed forward
    // throw crosses them: measurements show ~80px of lead clears 150px upright
    // but ~160px is needed once they are 180px wide, so the body player has to
    // lean forward to buy the distance.
    spikes: () => ({ width: 150 + Math.round(rng() * 40), height: 22 }),
    // A bomb is short: a clean hop clears it easily. Clipping it costs the run.
    bomb: () => ({ width: 30, height: 30 }),
    reef: () => ({ width: 45 + Math.round(rng() * 8), height: 66 + Math.round(rng() * 14) }),
    driftwood: () => ({ width: 60 + Math.round(rng() * 20), height: 28 + Math.round(rng() * 36) }),
    root: () => ({ width: 60 + Math.round(rng() * 20), height: 30 + Math.round(rng() * 28) }),
    log: () => ({ width: 70 + Math.round(rng() * 5), height: 78 + Math.round(rng() * 8) }),
    thorns: () => ({ width: 95, height: 40 }),
    tide: () => ({ width: 100, height: 42 }),
  };

  for (const [type, count] of Object.entries(course.obstacles)) {
    for (let i = 0; i < count; i++) {
      const spec = specs[type]();
      // Only `x` matters now: the height and tilt come from the road under the
      // footprint, so obstacles sit correctly on a climb or a descent. Placement
      // has to clear four rules: solid ground under the whole footprint, room
      // either side of a cliff, room from respawns and other obstacles, and —
      // the one that used to be missed — the barrier must be within reach of a
      // hop from the best spot on its run-up.
      let x = null;
      for (let tries = 0; tries < 600 && x === null; tries++) {
        const candidate = 1800 + rng() * (LENGTH - 3200);
        // Both edges must be on solid ground, otherwise the base would span a gap.
        if (groundAt(candidate) === null || groundAt(candidate + spec.width) === null) continue;
        if (gaps.some((g) => candidate + spec.width + 60 > g.start && candidate - 60 < g.start + g.width)) continue;
        if (checkpoints.some((cp) => candidate < cp + 300 && candidate + spec.width > cp - 300)) continue;
        if (obstacles.some((o) => candidate < o.x + o.width + 200 && candidate + spec.width + 200 > o.x)) continue;
        if (!isClearable({ terrain }, { ...spec, x: candidate }, candidate + spec.width / 2)) continue;
        x = candidate;
      }
      if (x === null) continue;
      const obstacle = { type, x: Math.round(x), width: spec.width, height: spec.height };
      if (type === 'tide') {
        obstacle.cycleMs = 4200 + Math.round(rng() * 1400);
        obstacle.activeMs = 1400 + Math.round(rng() * 400);
        obstacle.warningMs = 900;
        obstacle.offsetMs = Math.round(rng() * 3000);
      }
      obstacles.push(obstacle);
    }
  }
  obstacles.sort((a, b) => a.x - b.x);
  return obstacles;
}

/** Checkpoints every ~3000px, nudged to the flattest spot nearby so a respawn
 *  never drops the bike onto a steep face. */
function buildCheckpoints(terrain) {
  const slopeAt = (x) => {
    const seg = terrain.find((s) => x >= s.from.x && x <= s.to.x);
    return seg ? Math.abs((seg.to.y - seg.from.y) / (seg.to.x - seg.from.x)) : 9;
  };
  const onGround = (x) => terrain.some((s) => x >= s.from.x && x <= s.to.x);
  const points = [500];
  for (let target = 3000; target < LENGTH - 1000; target += 3000) {
    let best = null;
    for (let offset = 0; offset <= 900; offset += 10) {
      for (const x of [target + offset, target - offset]) {
        if (!onGround(x)) continue;
        // Look a little either side too: the bike needs room to settle.
        if (!onGround(x - 55) || !onGround(x + 55)) continue;
        if (!best || slopeAt(x) < best.slope) best = { x, slope: slopeAt(x) };
      }
      if (best && best.slope < .06) break;
    }
    if (best) points.push(best.x);
  }
  return points;
}

const files = [];
for (const [index, course] of COURSES.entries()) {
  const rng = mulberry32(1337 + index * 977);
  const profile = { ...course.profile, terms: profileTerms(course.profile) };
  const { terrain, gaps } = buildTerrain(profile, course.profile.gaps, rng);
  const checkpoints = buildCheckpoints(terrain);
  const obstacles = buildObstacles(course, terrain, gaps, checkpoints, rng);
  const map = {
    id: course.id,
    name: course.name,
    biome: course.biome,
    difficulty: course.difficulty,
    spawn: { x: 100, y: round(heightAt(100, profile) - 24 - 14) },
    finishX: LENGTH,
    terrain,
    obstacles,
    checkpoints,
  };
  files.push({ id: course.id, map });
  const maxGrade = Math.max(...terrain.map((s) => Math.abs((s.to.y - s.from.y) / (s.to.x - s.from.x))));
  const steep = Math.round((Math.atan(maxGrade) * 180) / Math.PI);
  const heights = terrain.map((s) => s.from.y);
  const drop = Math.round(Math.max(...heights) - Math.min(...heights));
  console.log(
    `${course.id.padEnd(9)} ${course.biome.padEnd(6)} ` +
    `segs=${String(terrain.length).padStart(4)} gaps=${String(gaps.length).padStart(2)} ` +
    `obst=${String(obstacles.length).padStart(2)} maxGrade=${String(steep).padStart(2)}deg ` +
    `relief=${String(drop).padStart(3)}px`,
  );
}

mkdirSync(MAPS_DIR, { recursive: true });
for (const { id, map } of files) {
  writeFileSync(join(MAPS_DIR, `${id}.json`), stringifyMap(map) + '\n', 'utf8');
}
console.log(`\nwrote ${files.length} maps to ${MAPS_DIR}`);

/**
 * Compact serialiser. The terrain is one row per segment on a single line, with
 * the rest of the map laid out normally: a thousand segments x four pretty
 * printed lines turned each course into ten thousand lines of JSON, which is
 * unreadable and makes every diff enormous.
 */
function stringifyMap(map) {
  // Terrain uses the `[x1,y1,x2,y2]` shorthand, which the loader expands into
  // `{from,to}` points; keeping the objects would put four pretty-printed lines
  // on every segment and make each course thousands of lines long.
  const terrain = map.terrain
    .map((s) => `    [${num(s.from.x)}, ${num(s.from.y)}, ${num(s.to.x)}, ${num(s.to.y)}]`)
    .join(',\n');
  const head = [
    `  "id": ${JSON.stringify(map.id)}`,
    `  "name": ${JSON.stringify(map.name)}`,
    `  "biome": ${JSON.stringify(map.biome)}`,
    `  "difficulty": ${map.difficulty}`,
    `  "spawn": ${JSON.stringify(map.spawn)}`,
    `  "finishX": ${map.finishX}`,
  ].join(',\n');
  const obstacles = map.obstacles.map((o) => '    ' + JSON.stringify(o)).join(',\n');
  const checkpoints = map.checkpoints.join(', ');
  return [
    '{',
    head + ',',
    '  "terrain": [\n' + terrain + '\n  ],',
    '  "obstacles": [\n' + obstacles + '\n  ],',
    `  "checkpoints": [${checkpoints}]`,
    '}',
  ].join('\n');
}

function num(v) {
  return Math.round(v * 10) / 10;
}