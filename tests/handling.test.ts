/**
 * Handling: the posture is the centre of gravity, so a rider who ignores the
 * grade falls over and a rider who steers into it survives. Those two halves are
 * the whole point of the body role, and they are cheap to keep honest.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/backend/src/game/simulation';
import { PHYSICS } from '../src/backend/src/game/config';

const idle = { pedal:false, lean:0, jump:false };
const flat = { id:'handling', name:'handling', spawn:{x:500,y:420}, finishX:20000,
  terrain:[{from:{x:0,y:420},to:{x:21000,y:420}}], obstacles:[], checkpoints:[500] };
const descent = { ...flat, terrain:[{from:{x:0,y:220},to:{x:21000,y:8620}}] };

function settled(t:any, course = flat): any {
  const s:any = new Simulation(course, {...PHYSICS, chaseSpeed:0, chaseMaxSpeed:0, killY:100000});
  t.after(()=>s.dispose());
  for (let i=0;i<30;i++) s.step(idle,1/60);
  return s;
}

test('a full forward posture held down a long descent tips the bike over the front', t => {
  const s = settled(t, descent);
  s.driveSpeed = 420;
  for (let i=0;i<240 && s.getCrashCount()===0;i++) s.step({pedal:true,lean:1,jump:false},1/60);
  assert.equal(s.getCrashCount(), 1, 'the grade plus a forward posture must end in a fall');
});

test('the same forward posture is harmless on level ground', t => {
  const s = settled(t);
  s.driveSpeed = 420;
  for (let i=0;i<240;i++) s.step({pedal:true,lean:1,jump:false},1/60);
  assert.equal(s.getCrashCount(), 0, 'without a hill there is nothing to tip the weight over');
});

test('steering the posture against the grade keeps the bike upright', t => {
  const climb = { ...flat, spawn:{x:500,y:200}, terrain:[
    {from:{x:0,y:200},to:{x:1000,y:200}},
    {from:{x:1000,y:200},to:{x:12000,y:200-11000*.5}},
  ] };
  const s = settled(t, climb);
  s.driveSpeed = 300;
  for (let i=0;i<400 && s.getCrashCount()===0;i++) {
    const b = s.snapshot('m',0,'playing').bike;
    const err = Math.atan2(Math.sin(b.angle-b.slope), Math.cos(b.angle-b.slope));
    const desired = Math.max(-1, Math.min(1, -err*3 - s.chassis.angularVelocity*60*1.2));
    const lean = Math.abs(desired-b.lean) > .12 ? Math.sign(desired-b.lean) : 0;
    s.step({pedal:true,lean,jump:false},1/60);
  }
  assert.equal(s.getCrashCount(), 0, 'correcting the posture is the skill, so it must work');
});
