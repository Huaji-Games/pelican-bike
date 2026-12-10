import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateMap, placeObstacles, groundHeightAt, slopeAt } from '../src/shared/src/types';

const COURSES = ['coast-01', 'coast-02', 'coast-03', 'woods-01', 'woods-02', 'woods-03'];
const load = (id: string) => inflateMap(JSON.parse(readFileSync(new URL(`../src/backend/maps/${id}.json`, import.meta.url)) as any));

/** Sum of slopes in one direction only, so a rolling profile does not cancel out. */
const climb = (map: any) =>
  map.terrain.reduce((sum: number, s: any) => sum + Math.max(0, (s.to.y - s.from.y) / (s.to.x - s.from.x)), 0);
const steepest = (map: any) =>
  Math.max(...map.terrain.map((s: any) => Math.abs((s.to.y - s.from.y) / (s.to.x - s.from.x))));
const cliffs = (map: any) =>
  map.terrain.slice(1).map((s: any, i: number) => s.from.x - map.terrain[i].to.x).filter((n: number) => n > 0);

test('every course spans the full 25000 length and is a single themed place', () => {
  for (const id of COURSES) {
    const map = load(id);
    assert.equal(map.finishX, 25000, `${id} must use the 25000 course length`);
    assert.ok(map.biome === 'beach' || map.biome === 'forest', `${id} needs one fixed backdrop`);
    assert.equal(map.id, id);
  }
});

test('the first three courses are coastal and the last three are woodland', () => {
  assert.deepEqual(COURSES.slice(0, 3).map((id) => load(id).biome), ['beach', 'beach', 'beach']);
  assert.deepEqual(COURSES.slice(3).map((id) => load(id).biome), ['forest', 'forest', 'forest']);
});

test('difficulty increases across the six courses', () => {
  const grades = COURSES.map((id) => steepest(load(id)));
  const climbs = COURSES.map((id) => climb(load(id)));
  for (let i = 1; i < COURSES.length; i++) {
    assert.ok(grades[i]! > grades[i - 1]!, `steeper expected: ${COURSES[i]} ${grades[i]} vs ${grades[i - 1]}`);
    assert.ok(climbs[i]! > climbs[i - 1]!, `more climbing expected: ${COURSES[i]}`);
  }
  assert.ok(Math.atan(grades[0]!) * 180 / Math.PI < 12, 'the first course should read as a gentle ride');
  assert.ok(Math.atan(grades[5]!) * 180 / Math.PI > 20, 'the last course should read as a hard climb');
});

test('terrain is a smooth curve rather than a handful of hand-written ramps', () => {
  for (const id of COURSES) {
    const map = load(id);
    assert.ok(map.terrain.length > 200, `${id} should be sampled into a fine curve, got ${map.terrain.length}`);
    for (let i = 1; i < map.terrain.length; i++) {
      const prev = map.terrain[i - 1]!;
      const cur = map.terrain[i]!;
      if (cur.from.x === prev.to.x) assert.ok(Math.abs(cur.from.y - prev.to.y) < .01, `${id} curve must not jump`);
    }
    // Slope may only change a little per segment; that is what "smooth" means.
    let worst = 0;
    for (let i = 1; i < map.terrain.length; i++) {
      const a = map.terrain[i - 1]!;
      const b = map.terrain[i]!;
      if (b.from.x !== a.to.x) continue;
      const sa = (a.to.y - a.from.y) / (a.to.x - a.from.x);
      const sb = (b.to.y - b.from.y) / (b.to.x - b.from.x);
      worst = Math.max(worst, Math.abs(sb - sa));
    }
    // 80px sampling can only represent so much curvature: on the steepest course
    // the slope may step by about .2 between neighbours and still read smooth.
    assert.ok(worst < .22, `${id} has a kink of ${worst.toFixed(2)} between segments`);
  }
});

test('obstacles are placed on solid ground, clear of cliffs, and sit on the road', () => {
  for (const id of COURSES) {
    const map = load(id);
    const edges = map.terrain.slice(1)
      .map((s: any, i: number) => [map.terrain[i].to.x, s.from.x])
      .filter(([end, start]: number[]) => start > end);
    const placed = placeObstacles(map.terrain, map.obstacles);
    for (const p of placed) {
      const o = p.obstacle;
      assert.ok(o.x > map.spawn.x, `${id}/${o.type} spawns behind the start`);
      assert.ok(o.x + o.width < map.finishX, `${id}/${o.type} is past the finish`);
      const straddles = edges.some(([end, start]: number[]) => o.x + o.width > end - 40 && o.x < start + 40);
      assert.ok(!straddles, `${id}/${o.type} at x=${o.x} is too close to a cliff edge`);
      // The whole point of the new format: an obstacle's base sits on the road
      // wherever it was dropped, so its resolved height must agree with the
      // terrain under it, no matter how steep that is.
      const ground = groundHeightAt(map.terrain, p.x);
      assert.ok(ground !== null, `${id}/${o.type} at x=${o.x} is not over terrain`);
      assert.ok(Math.abs(p.y - ground) < 1e-6, `${id}/${o.type} base floats off the road`);
      // And it is tilted to match, rather than staying flat on a slope.
      const expected = slopeAt(map.terrain, p.x);
      assert.ok(Math.abs(p.angle - expected) < 1e-6, `${id}/${o.type} is not aligned to the road`);
    }
  }
});

test('obstacles are allowed on slopes, and some courses actually use that', () => {
  // The old map format could only place level obstacles because it stored a y.
  // Now a slope is fine, and the harder courses should be full of them.
  for (const id of ['woods-02', 'woods-03']) {
    const map = load(id);
    const sloped = placeObstacles(map.terrain, map.obstacles)
      .filter((p) => Math.abs(p.angle) > 0.05);
    assert.ok(sloped.length > 0, `${id} should place some obstacles on a grade`);
    // A tilt over ~35 degrees would be a wall the bike cannot interact with
    // sensibly, so the generator should stay under it.
    for (const p of sloped) {
      assert.ok(Math.abs(p.angle) < 0.9, `${id}/${p.obstacle.type} is tilted ${(p.angle * 180 / Math.PI).toFixed(0)}deg`);
    }
  }
});

test('each course mixes tall barriers, spike beds and bombs, in growing numbers', () => {
  const counts = COURSES.map((id) => {
    const map = load(id);
    return {
      tall: map.obstacles.filter((o: any) => o.type === 'tall').length,
      spikes: map.obstacles.filter((o: any) => o.type === 'spikes').length,
      bomb: map.obstacles.filter((o: any) => o.type === 'bomb').length,
    };
  });
  for (const [i, c] of counts.entries()) {
    assert.ok(c.tall >= 2, `${COURSES[i]} needs tall barriers to test an upright hop`);
    assert.ok(c.spikes >= 1, `${COURSES[i]} needs spike beds to test a forward throw`);
    assert.ok(c.bomb >= 1, `${COURSES[i]} needs a bomb to punish a careless hop`);
  }
  assert.ok(counts[5]!.tall > counts[0]!.tall, 'the hardest course must have more barriers');
  assert.ok(counts[5]!.spikes > counts[0]!.spikes, 'the hardest course must have more spike beds');
  assert.ok(counts[5]!.bomb > counts[0]!.bomb, 'the hardest course must have more bombs');
});

test('tall barriers need an upright hop and spike beds need a forward throw', () => {
  // Numbers from the jump-arc and spike-clearance measurements: an upright hop
  // peaks around 105px of clearance with almost no reach, while a full forward
  // lean throws the bike about 160px further. A spike bed is lethal on contact,
  // so its width is what forces the body player to lean into the jump.
  const uprightClearance = 105;
  const leaningClearance = 46;
  for (const id of COURSES) {
    const map = load(id);
    for (const o of map.obstacles) {
      if (o.type === 'tall') {
        assert.ok(o.height < uprightClearance, `${id} tall barrier ${o.height} must be jumpable upright`);
        assert.ok(o.height > leaningClearance, `${id} tall barrier ${o.height} must be impossible with a lean`);
      }
      if (o.type === 'spikes') {
        assert.ok(o.width >= 140, `${id} spike bed ${o.width} is too narrow to demand a forward throw`);
        assert.ok(o.width <= 200, `${id} spike bed ${o.width} is too wide to clear at all`);
      }
      if (o.type === 'bomb') {
        // A bomb has to be small enough that a clean hop clears it easily.
        assert.ok(o.width <= 40 && o.height <= 40, `${id} bomb ${o.width}x${o.height} is too big to hop cleanly`);
      }
    }
  }
});