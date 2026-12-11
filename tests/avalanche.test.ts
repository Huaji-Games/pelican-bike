/**
 * The pursuer is what turns a solo downhill run into a match. Two rules matter:
 * it starts behind the rider, and it speeds up as the rider progresses so that
 * the last stretch is the tense part. Everything else is presentation.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import Matter from 'matter-js';
import { Simulation } from '../src/backend/src/game/simulation';
import { PHYSICS } from '../src/backend/src/game/config';

const map = { id:'flat', name:'flat', spawn:{x:100,y:420}, finishX:6000,
  terrain:[{from:{x:0,y:420},to:{x:7000,y:420}}], obstacles:[], checkpoints:[100] };
const idle = { pedal:false, lean:0, jump:false };

function at(sim:any, x:number) {
  const dx = x - sim.snapshot('m',0,'playing').bike.x;
  for (const body of [sim.chassis,sim.front,sim.rear]) Matter.Body.translate(body,{x:dx,y:0});
}
function chaseSpeed(sim:Simulation) {
  const before = sim.snapshot('m',0,'playing').chaseX;
  sim.step(idle,1/60);
  return (sim.snapshot('m',1,'playing').chaseX - before) * 60;
}

test('the pursuer starts behind the rider', () => {
  const sim = new Simulation(map);
  try {
    const s = sim.snapshot('m',0,'countdown');
    assert.equal(s.bike.x - s.chaseX, PHYSICS.chaseStartGap);
  } finally { sim.dispose(); }
});

test('the pursuer speeds up as the rider progresses', () => {
  const sim = new Simulation(map);
  try {
    assert.ok(Math.abs(chaseSpeed(sim) - PHYSICS.chaseSpeed) < .1, 'it should start at the base pace');
    at(sim, 6200);
    assert.ok(chaseSpeed(sim) > PHYSICS.chaseMaxSpeed - .2, 'and top out at the cap near the finish');
  } finally { sim.dispose(); }
});

test('dying never slows the pursuer down', () => {
  const sim:any = new Simulation(map);
  try {
    at(sim, 3050);
    const before = chaseSpeed(sim);
    sim.crash();
    assert.ok(Math.abs(chaseSpeed(sim) - before) < .2, 'a death must not reset the pressure');
  } finally { sim.dispose(); }
});
