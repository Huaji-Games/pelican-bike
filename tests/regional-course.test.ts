/**
 * The six generated courses are content, so the cheap failures are worth
 * catching: a course that is unplayable, an obstacle buried in the road, or a
 * difficulty ladder that does not actually get harder. Exact grade numbers are
 * not pinned - they move every time the generator is retuned.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateMap, placeObstacles, groundHeightAt, slopeAt } from '../src/shared/src/types';

const COURSES = ['coast-01','coast-02','coast-03','woods-01','woods-02','woods-03'];
const load = (id:string) => inflateMap(JSON.parse(readFileSync(new URL(`../src/backend/maps/${id}.json`, import.meta.url)) as any));

const steepest = (map:any) =>
  Math.max(...map.terrain.map((s:any) => Math.abs((s.to.y-s.from.y)/(s.to.x-s.from.x))));

test('every course is a single themed place of the same length', () => {
  for (const id of COURSES) {
    const map = load(id);
    assert.equal(map.id, id);
    assert.equal(map.finishX, 25000, `${id} must use the shared course length`);
    assert.ok(map.biome === 'beach' || map.biome === 'forest', `${id} needs one fixed backdrop`);
  }
  assert.deepEqual(COURSES.slice(0,3).map((id) => load(id).biome), ['beach','beach','beach']);
  assert.deepEqual(COURSES.slice(3).map((id) => load(id).biome), ['forest','forest','forest']);
});

test('the course ladder gets harder', () => {
  const grades = COURSES.map((id) => steepest(load(id)));
  for (let i=1;i<COURSES.length;i++) {
    assert.ok(grades[i]! > grades[i-1]!, `steeper expected: ${COURSES[i]} ${grades[i]} vs ${grades[i-1]}`);
  }
});

test('courses are smooth curves, not hand-written ramps with cliffs', () => {
  for (const id of COURSES) {
    const map = load(id);
    assert.ok(map.terrain.length > 200, `${id} should be sampled into a fine curve, got ${map.terrain.length}`);
    for (let i=1;i<map.terrain.length;i++) {
      const prev = map.terrain[i-1]!, cur = map.terrain[i]!;
      if (cur.from.x !== prev.to.x) continue;
      assert.ok(Math.abs(cur.from.y - prev.to.y) < .01, `${id} curve must not jump`);
    }
  }
});

test('every obstacle sits on the road, clear of cliffs, and has a playable size', () => {
  for (const id of COURSES) {
    const map = load(id);
    const edges = map.terrain.slice(1)
      .map((s:any,i:number) => [map.terrain[i].to.x, s.from.x])
      .filter(([end,start]:number[]) => start > end);
    const placed = placeObstacles(map.terrain, map.obstacles);
    for (const p of placed) {
      const o = p.obstacle;
      assert.ok(o.x > map.spawn.x, `${id}/${o.type} spawns behind the start`);
      assert.ok(o.x + o.width < map.finishX, `${id}/${o.type} is past the finish`);
      const straddles = edges.some(([end,start]:number[]) => o.x+o.width > end-40 && o.x < start+40);
      assert.ok(!straddles, `${id}/${o.type} at x=${o.x} is too close to a cliff edge`);
      const ground = groundHeightAt(map.terrain, p.x);
      assert.ok(ground !== null, `${id}/${o.type} at x=${o.x} is not over terrain`);
      assert.ok(Math.abs(p.y - ground) < 1e-6, `${id}/${o.type} base floats off the road`);
      assert.ok(Math.abs(p.angle - slopeAt(map.terrain, p.x)) < 1e-6, `${id}/${o.type} is not aligned to the road`);
      // Sizes that make the obstacle either untouchable or unfair.
      if (o.type === 'tall') assert.ok(o.height > 40 && o.height < 105, `${id} tall barrier ${o.height} is not jumpable`);
      if (o.type === 'spikes') assert.ok(o.width >= 140 && o.width <= 200, `${id} spike bed ${o.width} cannot be cleared sensibly`);
      if (o.type === 'bomb') assert.ok(o.width <= 40 && o.height <= 40, `${id} bomb is too big to hop cleanly`);
    }
  }
});

test('the hardest course has the most hazards', () => {
  const count = (id:string, type:string) => load(id).obstacles.filter((o:any) => o.type === type).length;
  for (const type of ['tall','spikes','bomb']) {
    assert.ok(count(COURSES[0]!, type) >= 1, `the first course still needs one ${type}`);
    assert.ok(count(COURSES[5]!, type) >= count(COURSES[0]!, type), `the last course needs at least as many ${type}`);
  }
});
