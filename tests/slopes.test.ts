/**
 * Obstacle and terrain physics. Both of these were real bugs in play: obstacles
 * used to have no hitbox at all, and a box on a slope used to sit buried in the
 * road. Keep the two collision truths, drop the exact-pixel assertions.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import Matter from 'matter-js';
import { Simulation } from '../src/backend/src/game/simulation';
import { PHYSICS } from '../src/backend/src/game/config';

const idle = { pedal:false, lean:0, jump:false };
const G = 420;

function course(obstacles:any[], slope = 0) {
  return {
    id:'probe', name:'probe', biome:'beach', spawn:{x:100,y:G-38}, finishX:12000,
    terrain: [
      { from:{x:0,y:G}, to:{x:1000,y:G} },
      { from:{x:1000,y:G}, to:{x:12000,y:G+11000*slope} },
    ],
    obstacles, checkpoints:[100],
  } as any;
}

test('a solid obstacle stops the bike instead of letting it pass through', () => {
  const reef = { type:'reef', x:5000, width:52, height:75 };
  const s:any = new Simulation(course([reef]), {...PHYSICS, chaseSpeed:0, chaseMaxSpeed:0, killY:1e9});
  try {
    for (let i=0;i<30;i++) s.step(idle,1/60);
    let reached = false, stopped = false;
    for (let i=0;i<1500;i++) {
      s.step({...idle,pedal:true},1/60);
      if (s.front.position.x + PHYSICS.wheelRadius >= 5000 - 6) reached = true;
      // The wall kills the speed on contact. Later the rider is set back for
      // another run-up, so the check is that it did stop, not that it is stopped
      // at the end of the window.
      if (reached && s.snapshot('m',0,'playing').bike.speed < 60) stopped = true;
    }
    assert.ok(reached, 'the bike should have reached the obstacle');
    assert.ok(s.front.position.x + PHYSICS.wheelRadius < 5060, 'it must not end up on the far side');
    assert.ok(stopped, 'and it should be stopped by the impact');
  } finally { s.dispose(); }
});

test('an obstacle body covers the visible box and is mounted on the road', () => {
  // A box built from the road downwards ends up entirely underground, which is
  // exactly how obstacles lost their hitboxes.
  const reef = { type:'reef', x:5000, width:52, height:75 };
  const s:any = new Simulation(course([reef]), {...PHYSICS, chaseSpeed:0, chaseMaxSpeed:0, killY:1e9});
  try {
    const body = (s.engine.world.bodies as any[]).find((b) => b.label === 'reef');
    assert.ok(body, 'the obstacle must have a physics body');
    assert.equal(body.isSensor, false, 'a reef is solid, not a sensor');
    assert.ok(body.bounds.min.y < G - 40, 'the hitbox must rise above the road');
    assert.ok(body.bounds.max.y > G + 40, 'and continue below it so a crest cannot undercut it');
  } finally { s.dispose(); }
});

test('an obstacle on a slope sits on the road and is tilted with it', () => {
  const slope = .3;
  const reef = { type:'reef', x:6000, width:52, height:75 };
  const s:any = new Simulation(course([reef], slope), {...PHYSICS, chaseSpeed:0, chaseMaxSpeed:0, killY:1e9});
  try {
    const body = (s.engine.world.bodies as any[]).find((b) => b.label === 'reef');
    const roadY = G + (reef.x + reef.width/2 - 1000) * slope;
    // The box covers `height` above the road and continues below it, so the top
    // is what must sit on the surface.
    assert.ok(body.bounds.min.y < roadY - 40, 'the box must rise above the road');
    assert.ok(body.bounds.max.y > roadY + 40, 'and reach below it so a crest cannot undercut it');
    assert.ok(Math.abs(body.angle) > .1, 'and it must lean with the grade');
  } finally { s.dispose(); }
});

test('ground contact follows the slope normal during fast uphill motion', () => {
  const s:any = new Simulation({...course([]), terrain:[{from:{x:0,y:820},to:{x:4000,y:-780}}]},
    {...PHYSICS, chaseSpeed:0, chaseMaxSpeed:0});
  try {
    const norm = Math.hypot(.4,1);
    Matter.Body.setPosition(s.rear,{x:1000 - .4/norm*24, y:420 - 1/norm*24});
    Matter.Body.setVelocity(s.rear,{x:6,y:-2.4});
    assert.equal(s.wheelGrounded(s.rear), true, 'a wheel climbing a hill must still count as grounded');
  } finally { s.dispose(); }
});

test('landing upside down kills, an aligned landing survives', () => {
  for (const hard of [false,true]) {
    const s:any = new Simulation(course([]), {...PHYSICS, chaseSpeed:0, chaseMaxSpeed:0});
    try {
      for (let i=0;i<30;i++) s.step(idle,1/60);
      const center = {...s.chassis.position};
      for (const b of [s.chassis,s.rear,s.front]) {
        if (hard) Matter.Body.rotate(b, Math.PI, center);
        Matter.Body.translate(b,{x:0,y:hard?-120:-45});
        Matter.Body.setVelocity(b,{x:hard?8:4,y:hard?8:2});
      }
      for (let i=0;i<40;i++) s.step(idle,1/60);
      assert.equal(s.getCrashCount(), hard ? 1 : 0);
    } finally { s.dispose(); }
  }
});
