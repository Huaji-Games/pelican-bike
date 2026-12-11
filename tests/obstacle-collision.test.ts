import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/backend/src/game/simulation';
import { PHYSICS } from '../src/backend/src/game/config';

const idle = { pedal: false, lean: 0, jump: false };
const G = 420;

function flatCourse(obstacles: any[], slope = 0) {
  return {
    id: 'probe', name: 'probe', biome: 'beach',
    spawn: { x: 100, y: G - 38 }, finishX: 12000,
    terrain: [
      { from: { x: 0, y: G }, to: { x: 1000, y: G } },
      { from: { x: 1000, y: G }, to: { x: 12000, y: G + 11000 * slope } },
    ],
    obstacles, checkpoints: [100],
  } as any;
}

test('a solid obstacle actually stops the bike', () => {
  // Regression: the obstacle body used to be built starting at the road and
  // extending *downwards*, so it ended up entirely below the surface and the
  // bike drove straight over every obstacle in the game.
  const reef = { type: 'reef', x: 5000, width: 52, height: 75 };
  const s: any = new Simulation(flatCourse([reef]), {
    ...PHYSICS, chaseSpeed: 0, chaseMaxSpeed: 0, killY: 1e9,
  });
  for (let i = 0; i < 30; i++) s.step(idle, 1 / 60);

  let hitFrame = -1;
  for (let i = 0; i < 1500; i++) {
    s.step({ ...idle, pedal: true }, 1 / 60);
    const nose = s.front.position.x + PHYSICS.wheelRadius;
    if (hitFrame < 0 && nose >= 5000 - 6) hitFrame = i;
  }
  const nose = s.front.position.x + PHYSICS.wheelRadius;
  assert.ok(hitFrame >= 0, 'the bike should have reached the obstacle');
  assert.ok(nose < 5060, `the bike must not pass through the obstacle (nose at ${nose.toFixed(0)})`);
  assert.ok(s.snapshot('m', 0, 'playing').bike.speed < 60, 'and it should have been stopped by it');
  s.dispose();
});

test('obstacle bodies rise above the road and sink below it', () => {
  // The box must cover the visible obstacle and continue below the surface so a
  // crest cannot undercut it. Getting this wrong is exactly the "no hitbox" bug.
  const reef = { type: 'reef', x: 5000, width: 52, height: 75 };
  const s: any = new Simulation(flatCourse([reef]), {
    ...PHYSICS, chaseSpeed: 0, chaseMaxSpeed: 0, killY: 1e9,
  });
  const body = (s.engine.world.bodies as any[]).find((b) => b.label === 'reef');
  assert.ok(body, 'the obstacle must have a physics body');
  assert.equal(body.isSensor, false, 'a reef is solid, not a sensor');
  // Top of the box should be `height` above the road, base well below it.
  assert.ok(Math.abs(body.bounds.min.y - (G - 75)) < 1, `top ${body.bounds.min.y} should be ${G - 75}`);
  assert.ok(body.bounds.max.y > G + 40, `base ${body.bounds.max.y} should reach below the road`);
  s.dispose();
});

test('an obstacle on a slope sits on the road, not under it', () => {
  const slope = 0.3; // about 17 degrees
  const reef = { type: 'reef', x: 6000, width: 52, height: 75 };
  const s: any = new Simulation(flatCourse([reef], slope), {
    ...PHYSICS, chaseSpeed: 0, chaseMaxSpeed: 0, killY: 1e9,
  });
  const body = (s.engine.world.bodies as any[]).find((b) => b.label === 'reef');
  // Road height at the obstacle's centre.
  const centreX = reef.x + reef.width / 2;
  const roadY = G + (centreX - 1000) * slope;
  // A rotated box's bounds include the rotation, so compare the body's *centre*
  // against where the middle of a `height + 80` deep box should sit.
  const expectedCentre = roadY - (reef.height - 80) / 2;
  assert.ok(Math.abs(body.position.y - expectedCentre) < 3,
    `centre y ${body.position.y.toFixed(1)} should be near ${expectedCentre.toFixed(1)}`);
  assert.ok(Math.abs(body.angle) > 0.1, 'a box on a slope must be tilted');
  s.dispose();
});