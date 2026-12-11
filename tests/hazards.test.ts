/**
 * Hazards are area effects that cost speed, not deaths. Two things a player
 * notices: an inactive tide is harmless, and an active one actually knocks the
 * bike back instead of only flashing a label.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import Matter from 'matter-js';
import { hazardPhase } from '../src/shared/src/environment';
import { Simulation } from '../src/backend/src/game/simulation';
import { PHYSICS } from '../src/backend/src/game/config';

const wave:any = { type:'tide', cycleMs:4800, activeMs:1600, warningMs:900, offsetMs:0 };
const flat = { id:'trap', name:'trap', spawn:{x:500,y:420}, finishX:6000,
  terrain:[{from:{x:0,y:420},to:{x:7000,y:420}}], obstacles:[], checkpoints:[500] };
const obstacle = { type:'thorns', x:440, y:385, width:140, height:35 };
const idle = { pedal:false, lean:0, jump:false };

test('a repeating hazard warns before it becomes active', () => {
  assert.equal(hazardPhase(wave,0), 'safe');
  assert.equal(hazardPhase(wave,2300), 'warning');
  assert.equal(hazardPhase(wave,3200), 'active');
  assert.equal(hazardPhase(wave,4800), 'safe');
});

test('an inactive tide is harmless while an active one hits', () => {
  for (const offsetMs of [0,3200]) {
    const sim = new Simulation({...flat,obstacles:[{...obstacle,type:'tide',offsetMs}]} as any,
      {...PHYSICS, chaseSpeed:0, chaseMaxSpeed:0});
    try {
      sim.step(idle,1/60);
      assert.equal(sim.snapshot('m',0,'playing').bike.hazardHits, offsetMs ? 1 : 0);
    } finally { sim.dispose(); }
  }
});

test('a hazard impact actually scrubs speed', () => {
  const sim:any = new Simulation({...flat,obstacles:[obstacle]} as any,
    {...PHYSICS, chaseSpeed:0, chaseMaxSpeed:0});
  try {
    sim.driveSpeed = 300;
    for (const b of [sim.chassis,sim.rear,sim.front]) Matter.Body.setVelocity(b,{x:5,y:0});
    sim.step(idle,1/60);
    assert.equal(sim.snapshot('m',0,'playing').bike.hazardHits, 1);
    assert.ok(sim.chassis.velocity.x < 3, 'the bike must slow down, not just flash');
    assert.ok(sim.driveSpeed < 160);
  } finally { sim.dispose(); }
});
