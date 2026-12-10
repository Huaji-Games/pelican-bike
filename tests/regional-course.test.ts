import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateMap } from '../src/shared/src/types';

const COURSES = ['coast-01', 'coast-02', 'coast-03', 'woods-01', 'woods-02', 'woods-03'];
const load = (id: string) => inflateMap(JSON.parse(readFileSync(new URL(`../src/backend/maps/${id}.json`, import.meta.url)) as any));

/** Sum of slopes in one direction only, so a rolling profile does not cancel out. */
const climb = (map: any) =>
  map.terrain.reduce((sum: number, s: any) => sum + Math.max(0, (s.to.y - s.from.y) / (s.to.x - s.from.x)), 0);
const steepest = (map: any) =>
  Math.max(...map.terrain.map((s: any) => Math.abs((s.to.y - s.from.y) / (s.to.x - s.from.x))));
const cliffs = (map: any) =>
  map.terrain.slice(1).map((s: any, i: number) => s.from.x - map.terrain[i].to.x).filter((n: number) => n > 0);

test('every course spans the full 40000 length and is a single themed place', () => {
  for (const id of COURSES) {
    const map = load(id);
    assert.equal(map.finishX, 40000, `${id} must use the 40000 course length`);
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
    assert.ok(map.terrain.length > 500, `${id} should be sampled into a fine curve, got ${map.terrain.length}`);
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
    assert.ok(worst < .12, `${id} has a kink of ${worst.toFixed(2)} between segments`);
  }
});

test('obstacles sit on reasonably flat ground and well clear of cliffs', () => {
  for (const id of COURSES) {
    const map = load(id);
    const slopeAt = (x: number) => {
      const seg = map.terrain.find((s: any) => x >= s.from.x && x <= s.to.x);
      return seg ? Math.abs((seg.to.y - seg.from.y) / (seg.to.x - seg.from.x)) : 99;
    };
    const edges = map.terrain.slice(1)
      .map((s: any, i: number) => [map.terrain[i].to.x, s.from.x])
      .filter(([end, start]: number[]) => start > end);
    for (const o of map.obstacles) {
      assert.ok(o.x > map.spawn.x, `${id}/${o.type} spawns behind the start`);
      assert.ok(o.x + o.width < map.finishX, `${id}/${o.type} is past the finish`);
      assert.ok(slopeAt(o.x) < .2, `${id}/${o.type} at x=${o.x} sits on a steep face`);
      const straddles = edges.some(([end, start]: number[]) => o.x + o.width > end - 40 && o.x < start + 40);
      assert.ok(!straddles, `${id}/${o.type} at x=${o.x} is too close to a cliff edge`);
    }
  }
});

test('each course mixes tall barriers with long marshes, in growing numbers', () => {
  const counts = COURSES.map((id) => {
    const map = load(id);
    return {
      tall: map.obstacles.filter((o: any) => o.type === 'tall').length,
      long: map.obstacles.filter((o: any) => o.type === 'long').length,
    };
  });
  for (const [i, c] of counts.entries()) {
    assert.ok(c.tall >= 2, `${COURSES[i]} needs tall barriers to test an upright hop`);
    assert.ok(c.long >= 1, `${COURSES[i]} needs long marshes to test a forward throw`);
  }
  assert.ok(counts[5]!.tall > counts[0]!.tall, 'the hardest course must have more barriers');
  assert.ok(counts[5]!.long > counts[0]!.long, 'the hardest course must have more marshes');
});

test('tall barriers need an upright hop and long marshes need a forward throw', () => {
  // Numbers from the jump-arc measurement: an upright hop peaks around 105px of
  // clearance with almost no reach; a full forward lean gets about 46px of
  // clearance but over 200px of travel.
  const clearance = { upright: 105, leaning: 46 };
  const reach = { upright: 33, leaning: 215 };
  for (const id of COURSES) {
    const map = load(id);
    for (const o of map.obstacles) {
      if (o.type === 'tall') {
        assert.ok(o.height < clearance.upright, `${id} tall barrier ${o.height} must be jumpable upright`);
        assert.ok(o.height > clearance.leaning, `${id} tall barrier ${o.height} must be impossible with a lean`);
      }
      if (o.type === 'long') {
        assert.ok(o.width > reach.upright + 20, `${id} marsh ${o.width} must be too wide for an upright hop`);
        assert.ok(o.width < reach.leaning, `${id} marsh ${o.width} must be crossable with a forward throw`);
      }
    }
  }
});